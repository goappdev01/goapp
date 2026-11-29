"""Authenticated PC2 transport ledger inside the existing PC1 coordinator.

No listeners, pairing material or production processes are created on import.
The existing jobs and reservation remain the only production queue and owner.
"""
import hashlib
import hmac
import io
import json
from pathlib import Path
import re
import secrets
import time

from factory_reservation import ReservationError


MAX_FRAME = 4 * 1024 * 1024
MAX_OUTPUT = 32 * 1024 * 1024
LEASE_SECONDS = 15


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def signature(key, timestamp, nonce, body):
    message = ("GO-WORKER-V1\nPC2\n" + str(timestamp) + "\n" + nonce + "\n" + canonical(body)).encode()
    return hmac.new(key, message, hashlib.sha256).hexdigest()


class RemoteWorkers:
    def __init__(self, bridge, *, key_loader=None, clock=time.time):
        self.b = bridge
        self.clock = clock
        self.key_loader = key_loader or self.load_key
        with bridge.db() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS factory_worker_nonces(nonce TEXT PRIMARY KEY, at REAL NOT NULL);
                CREATE TABLE IF NOT EXISTS factory_worker_state(
                    team TEXT PRIMARY KEY, boot TEXT NOT NULL, identity TEXT NOT NULL,
                    label TEXT NOT NULL, quota TEXT NOT NULL, seen REAL NOT NULL, idle INTEGER NOT NULL);
                CREATE TABLE IF NOT EXISTS factory_remote_tasks(
                    id TEXT PRIMARY KEY, job TEXT NOT NULL UNIQUE, execution_id TEXT NOT NULL,
                    generation INTEGER NOT NULL, state TEXT NOT NULL, boot TEXT,
                    spec TEXT NOT NULL, result TEXT, result_hash TEXT, stopped INTEGER NOT NULL DEFAULT 0);
                CREATE TABLE IF NOT EXISTS factory_remote_events(
                    task TEXT NOT NULL, stream TEXT NOT NULL, seq INTEGER NOT NULL,
                    data TEXT NOT NULL, PRIMARY KEY(task,stream,seq));
            """)

    def load_key(self):
        config = self.b.config.get("dual_factory", {}).get("worker", {})
        name = config.get("key_file")
        if not name:
            raise ReservationError("WORKER_PAIRING_REQUIRED", "PC2 requiere emparejamiento autorizado.")
        path = Path(name).resolve()
        if not path.is_relative_to(self.b.private.resolve()) or path.is_symlink():
            raise ReservationError("WORKER_PAIRING_REQUIRED", "La clave debe proceder del almacén privado autorizado.")
        key = self.b.protector.unprotect(path.read_bytes())
        if len(key) < 32:
            raise ReservationError("WORKER_PAIRING_REQUIRED", "El emparejamiento no es válido.")
        return key

    def authenticate(self, headers, body):
        try:
            timestamp = int(headers.get("X-GO-Worker-Time", ""))
            nonce = headers.get("X-GO-Worker-Nonce", "")
            mac = headers.get("X-GO-Worker-MAC", "")
            valid = (abs(self.clock() - timestamp) <= 60 and re.fullmatch(r"[a-f0-9]{32}", nonce)
                     and hmac.compare_digest(signature(self.key_loader(), timestamp, nonce, body), mac))
        except (ValueError, TypeError, OSError):
            valid = False
        if not valid:
            raise ReservationError("WORKER_AUTH_REQUIRED", "La solicitud del ejecutor no está autenticada.")
        with self.b.db() as db:
            db.execute("BEGIN IMMEDIATE")
            if db.execute("SELECT 1 FROM factory_worker_nonces WHERE nonce=?", (nonce,)).fetchone():
                raise ReservationError("WORKER_REPLAY", "La solicitud ya fue recibida.")
            db.execute("DELETE FROM factory_worker_nonces WHERE at<?", (self.clock() - 120,))
            db.execute("INSERT INTO factory_worker_nonces VALUES(?,?)", (nonce, self.clock()))

    def ready_in(self, db):
        try:
            self.key_loader()
        except (OSError, ReservationError):
            return False
        row = db.execute("SELECT * FROM factory_worker_state WHERE team='PC2'").fetchone()
        return bool(row and row["identity"] and 0 <= self.clock() - row["seen"] <= LEASE_SECONDS)

    def account(self):
        with self.b.db() as db:
            if not self.ready_in(db):
                return None, None
            row = db.execute("SELECT identity,label FROM factory_worker_state WHERE team='PC2'").fetchone()
            return row["identity"], row["label"]

    def quota(self):
        with self.b.db() as db:
            if not self.ready_in(db):
                return {"state": "unknown", "windows": []}, None
            row = db.execute("SELECT identity,quota FROM factory_worker_state WHERE team='PC2'").fetchone()
            return json.loads(row["quota"]), row["identity"]

    def recover_in(self, db):
        changed = db.execute("UPDATE factory_reservation SET state='recovery' WHERE id=1 AND team='PC2' AND state!='available'").rowcount
        if changed:
            self.b.factory.reservation.communication_uncertain = True

    def require_lease_in(self, db):
        if not self.ready_in(db):
            self.b.factory.reservation.communication_uncertain = True
            raise ReservationError("COORDINATOR_UNAVAILABLE", "PC2 perdió su comunicación verificada.")

    def process(self, payload, command, answer, scopes):
        with self.b.db() as db:
            self.b.factory.require_local_execution(db)
            owner = self.b.factory.reservation.core._row(db)
            if owner["team"] != "PC2":
                raise ReservationError("NOT_EXECUTION_OWNER", "La reserva no corresponde a PC2.")
            identity, _ = self.account()
            base = self.b.safety.git_command(payload["workspace"], "rev-parse", "HEAD").strip()
            dirty = self.b.safety.git_command(payload["workspace"], "status", "--porcelain")
            if dirty:
                raise ReservationError("REMOTE_WORKSPACE_DIRTY", "Conserva y revisa el trabajo previo antes de enviarlo a PC2.")
            spec = {"command": command[1:], "workspace": payload["workspace"], "answer": str(answer),
                    "base": base, "scopes": scopes, "identity": identity, "job": payload["job"],
                    "execution_id": owner["execution_id"], "generation": owner["generation"]}
        return RemoteProcess(self, spec)

    def submit(self, spec, prompt):
        spec = {**spec, "prompt": prompt}
        with self.b.db() as db:
            db.execute("BEGIN IMMEDIATE")
            self.b.factory.require_local_execution(db)
            owner = self.b.factory.reservation.core._row(db)
            if (owner["execution_id"], owner["generation"]) != (spec["execution_id"], spec["generation"]):
                raise ReservationError("NOT_EXECUTION_OWNER", "La generación cambió antes de enviar el trabajo.")
            if db.execute("SELECT 1 FROM factory_remote_tasks WHERE job=?", (spec["job"],)).fetchone():
                raise ReservationError("REMOTE_JOB_ALREADY_SENT", "El trabajo ya tiene una entrega registrada.")
            job = db.execute("SELECT state FROM jobs WHERE id=?", (spec["job"],)).fetchone()
            if not job or job[0] != "running":
                raise ReservationError("REMOTE_JOB_NOT_RUNNING", "La cola del coordinador no autorizó este trabajo.")
            identifier = secrets.token_hex(16)
            db.execute("INSERT INTO factory_remote_tasks(id,job,execution_id,generation,state,spec) VALUES(?,?,?,?,'queued',?)",
                       (identifier, spec["job"], spec["execution_id"], spec["generation"], canonical(spec)))
            return identifier

    def task_in(self, db, body):
        row = db.execute("SELECT * FROM factory_remote_tasks WHERE id=?", (body.get("task"),)).fetchone()
        if not row or row["boot"] != body.get("boot"):
            raise ReservationError("REMOTE_TASK_NOT_OWNED", "El trabajo pertenece a otra ejecución del ejecutor.")
        owner = self.b.factory.reservation.core._row(db)
        if (owner["team"], owner["execution_id"], owner["generation"]) != ("PC2", row["execution_id"], row["generation"]):
            raise ReservationError("NOT_EXECUTION_OWNER", "El recibo pertenece a otra generación.")
        return row, owner

    def handle(self, body):
        if not isinstance(body, dict) or not isinstance(body.get("boot"), str) or not re.fullmatch(r"[a-f0-9]{32}", body["boot"]):
            raise ReservationError("WORKER_FRAME_INVALID", "Identificación del ejecutor inválida.")
        op = body.get("op")
        with self.b.db() as db:
            db.execute("BEGIN IMMEDIATE")
            worker = db.execute("SELECT * FROM factory_worker_state WHERE team='PC2'").fetchone()
            if op == "hello":
                identity, label = body.get("identity"), body.get("label")
                if not isinstance(identity, str) or not re.fullmatch(r"[a-f0-9]{64}", identity) or not isinstance(label, str) or len(label) > 100:
                    raise ReservationError("WORKER_ACCOUNT_REQUIRED", "Verifica la cuenta Codex del PC2.")
                if worker and (worker["boot"] != body["boot"] or worker["identity"] != identity):
                    self.recover_in(db)
                db.execute("INSERT OR REPLACE INTO factory_worker_state VALUES('PC2',?,?,?,?,?,?)",
                           (body["boot"], identity, label, canonical(body.get("quota", {"state": "unknown", "windows": []})),
                            self.clock(), int(body.get("idle") is True)))
                return {"registered": True, "lease_seconds": LEASE_SECONDS}
            if not worker or worker["boot"] != body["boot"]:
                raise ReservationError("WORKER_BOOT_CHANGED", "Registra y revisa la instancia del ejecutor.")
            expired = self.clock() - worker["seen"] > LEASE_SECONDS
            if expired:
                self.recover_in(db)
            db.execute("UPDATE factory_worker_state SET seen=? WHERE team='PC2'", (self.clock(),))
            owner = self.b.factory.reservation.core._row(db)
            allowed = owner["state"] == "producing" and owner["team"] == "PC2" and not self.b.factory.reservation.communication_uncertain
            if op == "poll":
                if not allowed:
                    return {"task": None, "stop": True}
                row = db.execute("SELECT * FROM factory_remote_tasks WHERE state='queued' AND execution_id=? AND generation=? ORDER BY rowid LIMIT 1",
                                 (owner["execution_id"], owner["generation"])).fetchone()
                if row:
                    db.execute("UPDATE factory_remote_tasks SET state='claimed',boot=? WHERE id=? AND state='queued'", (body["boot"], row["id"]))
                    db.execute("UPDATE factory_worker_state SET idle=0 WHERE team='PC2'")
                    return {"task": row["id"], "spec": json.loads(row["spec"]), "stop": False}
                return {"task": None, "stop": False}
            row, owner = self.task_in(db, body)
            if op == "permit":
                if not allowed or row["state"] not in ("claimed", "running"):
                    return {"start": False, "stop": True}
                db.execute("UPDATE factory_remote_tasks SET state='running' WHERE id=?", (row["id"],))
                return {"start": True, "stop": False}
            if op == "heartbeat":
                return {"stop": not allowed}
            if op == "events":
                if row["state"] not in ("running", "result", "applying", "applied"):
                    raise ReservationError("REMOTE_TASK_STATE", "La ejecución no admite eventos.")
                for event in body.get("events", []):
                    stream, seq, data = event.get("stream"), event.get("seq"), event.get("data")
                    if stream not in ("stdout", "stderr") or type(seq) is not int or seq < 0 or not isinstance(data, str) or len(data.encode()) > 262144:
                        raise ReservationError("REMOTE_EVENT_INVALID", "Evento de ejecución inválido.")
                    previous = db.execute("SELECT data FROM factory_remote_events WHERE task=? AND stream=? AND seq=?", (row["id"], stream, seq)).fetchone()
                    if previous:
                        if previous[0] != data:
                            raise ReservationError("REMOTE_EVENT_CHANGED", "El evento ya recibido cambió.")
                        continue
                    expected = db.execute("SELECT COUNT(*) FROM factory_remote_events WHERE task=? AND stream=?", (row["id"], stream)).fetchone()[0]
                    size = db.execute("SELECT COALESCE(SUM(length(CAST(data AS BLOB))),0) FROM factory_remote_events WHERE task=?", (row["id"],)).fetchone()[0]
                    if seq != expected or size + len(data.encode()) > MAX_OUTPUT:
                        raise ReservationError("REMOTE_EVENT_GAP", "El registro está incompleto o excede el límite.")
                    db.execute("INSERT INTO factory_remote_events VALUES(?,?,?,?)", (row["id"], stream, seq, data))
                return {"received": True, "stop": not allowed}
            if op == "result":
                result = body.get("result")
                if not isinstance(result, dict) or result.get("tree_empty") is not True or type(result.get("exit_code")) is not int:
                    raise ReservationError("REMOTE_STOP_UNVERIFIED", "Falta acreditar la finalización del árbol de procesos.")
                counts = result.get("counts")
                if not isinstance(counts, dict) or set(counts) != {"stdout", "stderr"}:
                    raise ReservationError("REMOTE_EVENT_GAP", "Falta verificar el registro de ejecución.")
                for stream, count in counts.items():
                    actual = db.execute("SELECT COUNT(*) FROM factory_remote_events WHERE task=? AND stream=?", (row["id"], stream)).fetchone()[0]
                    if type(count) is not int or count != actual:
                        raise ReservationError("REMOTE_EVENT_GAP", "El registro de ejecución está incompleto.")
                fingerprint = hashlib.sha256(canonical(result).encode()).hexdigest()
                if row["result_hash"]:
                    if row["result_hash"] != fingerprint:
                        raise ReservationError("REMOTE_RESULT_CHANGED", "El resultado ya recibido cambió.")
                    return {"received": True}
                if row["state"] not in ("claimed", "running"):
                    raise ReservationError("REMOTE_TASK_STATE", "El resultado requiere revisión.")
                db.execute("UPDATE factory_remote_tasks SET state='result',result=?,result_hash=?,stopped=1 WHERE id=?",
                           (canonical(result), fingerprint, row["id"]))
                db.execute("UPDATE factory_worker_state SET idle=1 WHERE team='PC2'")
                self.b.audit("remote_result_received", {"task": row["id"], "job": row["job"],
                             "execution_id": row["execution_id"], "generation": row["generation"],
                             "result_sha256": fingerprint, "tree_empty": True}, db)
                if result.get("interrupted"):
                    self.recover_in(db)
                return {"received": True}
            raise ReservationError("WORKER_OPERATION_INVALID", "Operación del ejecutor no admitida.")

    def read(self, identifier):
        with self.b.db() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT * FROM factory_remote_tasks WHERE id=?", (identifier,)).fetchone()
            if not self.ready_in(db):
                self.recover_in(db)
                return dict(row), False
            return dict(row), True

    def stopped(self, reservation):
        with self.b.db() as db:
            if not self.ready_in(db):
                return False
            worker = db.execute("SELECT * FROM factory_worker_state WHERE team='PC2'").fetchone()
            tasks = db.execute("SELECT * FROM factory_remote_tasks WHERE execution_id=? AND generation=?",
                               (reservation["execution_id"], reservation["generation"])).fetchall()
            return bool(worker["idle"] and all(row["stopped"] and row["boot"] == worker["boot"] for row in tasks))

    def effects_settled_in(self, db, reservation):
        return not db.execute("SELECT 1 FROM factory_remote_tasks WHERE execution_id=? AND generation=? AND state!='applied'",
                              (reservation["execution_id"], reservation["generation"])).fetchone()


class RemoteInput(io.StringIO):
    def __init__(self, process):
        super().__init__()
        self.process = process

    def close(self):
        if not self.closed:
            try:
                self.process.identifier = self.process.hub.submit(self.process.spec, self.getvalue())
            finally:
                self.process.input_closed = True
                super().close()


class RemoteOutput:
    def __init__(self, process, stream):
        self.process, self.stream, self.seq = process, stream, 0

    def __iter__(self):
        while True:
            if not self.process.identifier:
                if self.process.input_closed:
                    return
                time.sleep(0.05)
                continue
            with self.process.hub.b.db() as db:
                event = db.execute("SELECT data FROM factory_remote_events WHERE task=? AND stream=? AND seq=?",
                                   (self.process.identifier, self.stream, self.seq)).fetchone()
            if event:
                self.seq += 1
                yield event[0]
                continue
            row, online = self.process.hub.read(self.process.identifier)
            if row["state"] in ("result", "applying", "applied") or not online:
                return
            time.sleep(0.1)


class RemoteProcess:
    pid = None

    def __init__(self, hub, spec):
        self.hub, self.spec, self.identifier = hub, spec, None
        self.input_closed = False
        self.stdin = RemoteInput(self)
        self.stdout = RemoteOutput(self, "stdout")
        self.stderr = RemoteOutput(self, "stderr")

    def poll(self):
        if not self.identifier:
            return None
        row, _ = self.hub.read(self.identifier)
        return json.loads(row["result"])["exit_code"] if row["result"] else None

    def wait(self):
        row, online = self.hub.read(self.identifier)
        if not row["result"] or not online:
            raise ReservationError("REMOTE_RESULT_UNCERTAIN", "La entrega permanece pendiente de conciliación.")
        result = json.loads(row["result"])
        if result.get("interrupted"):
            raise ReservationError("REMOTE_INTERRUPTED", "Se conservó el trabajo interrumpido del PC2.")
        from factory_worker import import_result
        try:
            import_result(self.hub, row, self.spec, result)
        except BaseException:
            with self.hub.b.db() as db:
                self.hub.recover_in(db)
            raise
        return result["exit_code"]
