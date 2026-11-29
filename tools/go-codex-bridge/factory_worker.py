"""PC2 pull executor. Pairing and --run are explicit, with no local factory queue."""
import argparse
import hashlib
import hmac
import json
import os
from pathlib import Path
import queue
import re
import secrets
import subprocess
import threading
import time
from types import SimpleNamespace
import urllib.parse
import urllib.request

from factory_remote import MAX_FRAME, canonical, signature
from factory_reservation import ReservationError


def git(repository, *args, data=None):
    from codex_quota import worker_environment
    env = {**worker_environment(), "GIT_TERMINAL_PROMPT": "0", "GCM_INTERACTIVE": "never"}
    result = subprocess.run(["git", "-C", str(repository), *args], input=data,
                            capture_output=True, env=env, timeout=60,
                            creationflags=0x08000000 if os.name == "nt" else 0)
    if result.returncode:
        raise ReservationError("REMOTE_GIT_FAILED", "La copia de trabajo requiere revisión local.")
    return result.stdout.decode("utf-8")


def patch_paths(workspace, patch, scopes):
    from wheel_effects import _relative, within_scope
    if len(patch.encode()) > MAX_FRAME // 2:
        raise ReservationError("REMOTE_PATCH_SIZE", "El parche excede el límite de entrega.")
    for line in patch.splitlines():
        if line.startswith(("new file mode ", "deleted file mode ", "old mode ", "new mode ")) and line.rsplit(" ", 1)[-1] != "100644":
            raise ReservationError("REMOTE_PATCH_MODE", "El parche contiene enlaces o modos no autorizados.")
    raw = git(workspace, "apply", "--numstat", "-z", data=patch.encode()) if patch else ""
    paths = []
    for item in filter(None, raw.split("\0")):
        fields = item.split("\t", 2)
        if len(fields) != 3:
            raise ReservationError("REMOTE_PATCH_PATH", "La entrega contiene una ruta ambigua.")
        paths.append(_relative(fields[2]))
    if not within_scope(paths, scopes):
        raise ReservationError("REMOTE_PATCH_SCOPE", "El parche excede los archivos autorizados.")
    for name in paths:
        path = Path(workspace) / name
        if path.resolve() != path.absolute():
            raise ReservationError("REMOTE_PATCH_PATH", "La ruta atraviesa un enlace.")
    return paths


def import_result(hub, row, spec, result):
    from puente import atomic
    workspace = Path(spec["workspace"])
    patch, answer = result.get("patch"), result.get("answer")
    if not isinstance(patch, str) or not isinstance(answer, str) or len(answer.encode()) > 1024 * 1024:
        raise ReservationError("REMOTE_RESULT_INVALID", "La entrega está incompleta.")
    patch_paths(workspace, patch, spec["scopes"])
    with hub.b.factory.lock, hub.b.mutex:
        with hub.b.db() as db:
            db.execute("BEGIN IMMEDIATE")
            hub.b.factory.require_local_execution(db)
            owner = hub.b.factory.reservation.core._row(db)
            if (owner["team"], owner["execution_id"], owner["generation"]) != ("PC2", spec["execution_id"], spec["generation"]):
                raise ReservationError("NOT_EXECUTION_OWNER", "La entrega pertenece a una generación anterior.")
            current = db.execute("SELECT * FROM factory_remote_tasks WHERE id=?", (row["id"],)).fetchone()
            if current["result_hash"] != row["result_hash"] or current["state"] not in ("result", "applying", "applied"):
                raise ReservationError("REMOTE_RESULT_CHANGED", "La entrega cambió durante la revisión.")
            if git(workspace, "rev-parse", "HEAD").strip() != spec["base"]:
                raise ReservationError("REMOTE_BASE_CHANGED", "La base local cambió. Se conserva la entrega.")
            state = current["state"]
            if state == "result":
                if git(workspace, "status", "--porcelain"):
                    raise ReservationError("REMOTE_WORKSPACE_DIRTY", "Hay cambios locales que requieren revisión.")
                db.execute("UPDATE factory_remote_tasks SET state='applying' WHERE id=?", (row["id"],))
        if state == "result" and patch:
            git(workspace, "apply", "--check", "--whitespace=nowarn", data=patch.encode())
            git(workspace, "apply", "--intent-to-add", "--whitespace=nowarn", data=patch.encode())
        # If a response or coordinator process was lost after apply, reconcile
        # the actual diff. Never apply the same patch a second time.
        if git(workspace, "diff", "--binary", "HEAD") != patch:
            raise ReservationError("REMOTE_APPLY_UNCERTAIN", "El parche local requiere conciliación.")
        atomic(Path(spec["answer"]), answer.encode("utf-8"))
        with hub.b.db() as db:
            db.execute("UPDATE factory_remote_tasks SET state='applied' WHERE id=? AND result_hash=?",
                       (row["id"], row["result_hash"]))


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_args, **_kwargs):
        raise OSError("Worker endpoint redirects require review")


class WorkerClient:
    def __init__(self, url, key, *, opener=None, clock=time.time):
        parsed = urllib.parse.urlsplit(url)
        if (parsed.scheme != "https" or not parsed.hostname or not parsed.hostname.endswith(".ts.net")
                or parsed.path != "/remote/" or parsed.username or parsed.password or parsed.query or parsed.fragment):
            raise ReservationError("WORKER_URL_INVALID", "Configura el panel privado autorizado del PC1.")
        self.url, self.key, self.clock = url + "worker", key, clock
        self.opener = opener or urllib.request.build_opener(NoRedirect())

    def call(self, body):
        timestamp, nonce = int(self.clock()), secrets.token_hex(16)
        request = urllib.request.Request(self.url, data=canonical(body).encode(), method="POST", headers={
            "Content-Type": "application/json", "X-GO-Worker-Time": str(timestamp),
            "X-GO-Worker-Nonce": nonce, "X-GO-Worker-MAC": signature(self.key, timestamp, nonce, body)})
        with self.opener.open(request, timeout=5) as response:
            raw = response.read(MAX_FRAME + 1)
        if len(raw) > MAX_FRAME:
            raise OSError("Worker response exceeds the limit")
        result = json.loads(raw)
        if not isinstance(result, dict):
            raise OSError("Invalid coordinator response")
        return result


class Worker:
    def __init__(self, config, key, *, client=None, process_factory=None, account_reader=None, dependency_preparer=None):
        self.config, self.key = config, key
        self.root = Path(config["workspace_root"]).resolve()
        self.repository = Path(config["repository"]).resolve()
        self.client = client or WorkerClient(config["coordinator_url"], key)
        from factory_process import TreeProcess
        self.process_factory = process_factory or TreeProcess
        self.account_reader = account_reader or self.read_account
        self.dependency_preparer = dependency_preparer or self.prepare_dependencies
        self.boot = secrets.token_hex(16)

    def read_account(self):
        from codex_quota import read_quota, read_account
        sign = lambda data: hmac.new(self.key, canonical(data).encode(), hashlib.sha256).hexdigest()
        identity, label = read_account(self.config["codex_executable"], sign)
        quota, observed = read_quota(self.config["codex_executable"], sign)
        if not identity or observed != identity:
            raise ReservationError("WORKER_ACCOUNT_REQUIRED", "Verifica la sesión Codex del PC2.")
        return identity, label, quota

    def save(self, path, data):
        from puente import atomic
        atomic(path, canonical(data).encode())

    def prepare(self, task, spec):
        if not re.fullmatch(r"[a-f0-9]{32}", task) or not re.fullmatch(r"[a-f0-9]{40}", spec.get("base", "")):
            raise ReservationError("REMOTE_TASK_INVALID", "La entrega no identifica una base válida.")
        origin = git(self.repository, "remote", "get-url", "origin").strip()
        if origin not in ("https://github.com/goappdev01/goapp", "https://github.com/goappdev01/goapp.git",
                          "git@github.com:goappdev01/goapp", "git@github.com:goappdev01/goapp.git"):
            raise ReservationError("REMOTE_REPOSITORY_INVALID", "El repositorio no corresponde a GO.")
        try:
            git(self.repository, "cat-file", "-e", spec["base"] + "^{commit}")
        except ReservationError:
            git(self.repository, "fetch", "--no-tags", "origin", "refs/heads/main")
            git(self.repository, "cat-file", "-e", spec["base"] + "^{commit}")
        folder = self.root / task
        if folder.exists():
            raise ReservationError("REMOTE_TASK_ALREADY_EXISTS", "Conserva y concilia el trabajo anterior.")
        folder.mkdir(parents=True)
        workspace = folder / "workspace"
        factory_id = self.config.get("factory_id", "F02")
        if factory_id not in ("F01", "F02"):
            raise ReservationError("FACTORY_PROFILE_INVALID", "La fábrica no tiene un identificador autorizado.")
        git(self.repository, "worktree", "add", "-b", f"codex/{factory_id.lower()}-{task}", str(workspace), spec["base"])
        return folder, workspace

    def prepare_dependencies(self, folder, workspace, task):
        from wheel_effects import WheelEffects
        if self.config.get("prepare_dependencies") is not True:
            raise ReservationError("WORKER_DEPENDENCIES_REQUIRED", "Autoriza y prepara las dependencias privadas del worktree antes de producir.")
        # Reuse the existing isolated dependency recovery, without a Bridge,
        # SQLite queue, OAuth vault or coordinator credentials on PC2.
        def audit(event, data):
            self.save(folder / "dependencies.json", {"event": event, "data": data})
        bridge = SimpleNamespace(home=folder, config=self.config, audit=audit)
        effects = WheelEffects(SimpleNamespace(bridge=bridge, Error=ReservationError))
        effects._dependencies(workspace, task)

    @staticmethod
    def mapped_command(config, spec, workspace, answer):
        arguments = list(spec["command"])
        if not all(isinstance(item, str) for item in arguments) or "exec" not in arguments or "resume" in arguments:
            raise ReservationError("REMOTE_COMMAND_INVALID", "La ejecución conservada requiere revisión.")
        for flag, expected, actual in (("-C", spec["workspace"], str(workspace)), ("-o", spec["answer"], str(answer))):
            if arguments.count(flag) != 1:
                raise ReservationError("REMOTE_COMMAND_INVALID", "El destino de ejecución es ambiguo.")
            index = arguments.index(flag) + 1
            if index >= len(arguments) or arguments[index] != expected:
                raise ReservationError("REMOTE_COMMAND_INVALID", "El destino cambió durante la entrega.")
            arguments[index] = actual
        return [config["codex_executable"], *arguments]

    def run_task(self, frame):
        task, spec = frame["task"], frame["spec"]
        self.save(self.root / "claim.json", {"boot": self.boot, **frame})
        context = {"boot": self.boot, "task": task}
        preparation_done, preparation_denied = threading.Event(), threading.Event()

        def keep_preparation_alive():
            while not preparation_done.wait(1):
                try:
                    if self.client.call({**context, "op": "heartbeat"}).get("stop"):
                        preparation_denied.set()
                        return
                except Exception:
                    preparation_denied.set()
                    return

        guard = threading.Thread(target=keep_preparation_alive, daemon=True)
        guard.start()
        try:
            return self._run_task(frame, preparation_done, preparation_denied)
        finally:
            preparation_done.set()
            guard.join(timeout=6)

    def _run_task(self, frame, preparation_done, preparation_denied):
        task, spec = frame["task"], frame["spec"]
        identity, _, _ = self.account_reader()
        if identity != spec["identity"]:
            raise ReservationError("WORKER_ACCOUNT_CHANGED", "La cuenta Codex cambió antes de ejecutar.")
        folder, workspace = self.prepare(task, spec)
        journal = folder / "delivery.json"
        context = {"boot": self.boot, "task": task}
        self.save(journal, {**context, "state": "claimed", "spec": spec})
        if spec["scopes"]:
            self.dependency_preparer(folder, workspace, task)
        preparation_done.set()
        if preparation_denied.is_set():
            raise ReservationError("REMOTE_START_DENIED", "La preparación perdió autorización de comunicación.")
        permit = self.client.call({**context, "op": "permit"})
        if permit.get("start") is not True:
            raise ReservationError("REMOTE_START_DENIED", "El coordinador impide iniciar este trabajo.")
        self.save(journal, {**context, "state": "starting", "spec": spec})
        from codex_quota import worker_environment
        from wheel_effects import node_environment
        command = self.mapped_command(self.config, spec, workspace, folder / "answer.txt")
        environment = worker_environment()
        environment.update(GIT_TERMINAL_PROMPT="0", GCM_INTERACTIVE="never", PYTHONUTF8="1",
                           NODE_OPTIONS=node_environment()["NODE_OPTIONS"])
        process = self.process_factory(command, cwd=str(workspace), env=environment, stdin=subprocess.PIPE,
                                       stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace")
        process.start_monitor()
        output = queue.Queue(maxsize=1024)
        abort_readers = threading.Event()
        reader_errors = queue.Queue(maxsize=2)
        input_done = threading.Event()
        input_errors = queue.Queue(maxsize=1)
        counts = {"stdout": 0, "stderr": 0}

        def publish(item):
            while not abort_readers.is_set():
                try:
                    output.put(item, timeout=0.1)
                    return
                except queue.Full:
                    continue

        def read(stream, pipe):
            from puente import scrub
            try:
                with (folder / ("raw-" + stream + ".log")).open("w", encoding="utf-8") as log:
                    for line in iter(lambda: pipe.readline(262145), ""):
                        if len(line.encode()) > 262144:
                            raise OSError("Worker output line exceeds the delivery limit")
                        clean = scrub(line)
                        log.write(clean)
                        log.flush()
                        publish({"stream": stream, "data": clean})
                        if abort_readers.is_set():
                            return
            except Exception as error:
                reader_errors.put(type(error).__name__)
            finally:
                publish({"stream": stream, "closed": True})

        readers = [threading.Thread(target=read, args=(name, getattr(process, name)), daemon=True)
                   for name in counts]

        def write_input():
            try:
                process.stdin.write(spec["prompt"])
                process.stdin.close()
            except Exception as error:
                input_errors.put(type(error).__name__)
            finally:
                input_done.set()

        writer = threading.Thread(target=write_input, daemon=True)
        interrupted, closed = False, set()
        last_contact = 0
        try:
            self.save(journal, {**context, "state": "running", "pid": process.pid, "spec": spec})
            for reader in readers:
                reader.start()
            writer.start()
            while not input_done.is_set() or len(closed) != 2 or process.poll() is None:
                if process.poll() is not None and not process.tree_empty:
                    process.wait()
                events = []
                size = 0
                while size < 262144:
                    try:
                        item = output.get(timeout=0.05)
                    except queue.Empty:
                        break
                    name = item["stream"]
                    if item.get("closed"):
                        closed.add(name)
                        continue
                    item["seq"] = counts[name]
                    counts[name] += 1
                    with (folder / (name + ".jsonl")).open("a", encoding="utf-8") as stream:
                        stream.write(canonical(item) + "\n")
                        stream.flush()
                    size += len(item["data"].encode())
                    events.append(item)
                failed_io = not reader_errors.empty() or not input_errors.empty()
                if events:
                    reply = self.client.call({**context, "op": "events", "events": events})
                    last_contact = time.monotonic()
                elif failed_io:
                    raise OSError("Worker execution input or log remains unverified")
                elif time.monotonic() - last_contact >= 1:
                    reply = self.client.call({**context, "op": "heartbeat"})
                    last_contact = time.monotonic()
                else:
                    continue
                if failed_io:
                    raise OSError("Worker execution input or log remains unverified")
                if reply.get("stop"):
                    interrupted = True
                    process.stop()
            if not input_errors.empty() or not reader_errors.empty():
                raise OSError("Worker execution input or log remains unverified")
            exit_code = process.wait()
        except BaseException:
            interrupted = True
            abort_readers.set()
            process.stop()
            exit_code = process.poll()
        finally:
            for reader in readers:
                if reader.ident is not None:
                    reader.join(timeout=5)
            if writer.ident is not None:
                writer.join(timeout=5)
        self.save(journal, {**context, "state": "process-stopped", "tree_empty": process.tree_empty,
                            "exit_code": exit_code, "spec": spec})
        if self.account_reader()[0] != identity:
            interrupted = True
        from wheel_effects import _relative, within_scope
        fresh = list(filter(None, git(workspace, "ls-files", "--others", "--exclude-standard", "-z").split("\0")))
        if not within_scope([_relative(name) for name in fresh], spec["scopes"]):
            raise ReservationError("REMOTE_PATCH_SCOPE", "Se conserva el trabajo que excede el alcance.")
        if fresh:
            git(workspace, "add", "--intent-to-add", "--", *fresh)
        patch = git(workspace, "diff", "--binary", "HEAD")
        patch_paths(workspace, patch, spec["scopes"])
        answer = folder / "answer.txt"
        from puente import scrub
        result = {"exit_code": exit_code, "tree_empty": process.tree_empty, "interrupted": interrupted,
                  "patch": patch, "answer": scrub(answer.read_text(encoding="utf-8-sig")) if answer.exists() else "",
                  "counts": counts}
        self.save(journal, {**context, "state": "finished", "result": result, "spec": spec})
        self.client.call({**context, "op": "result", "result": result})
        self.save(journal, {**context, "state": "received", "result": result, "spec": spec})

    def retry_delivery(self, folder):
        folder = Path(folder).resolve()
        if folder.parent != self.root:
            raise ReservationError("REMOTE_RECOVERY_PATH", "Selecciona la entrega dentro del espacio privado del ejecutor.")
        journal = json.loads((folder / "delivery.json").read_text(encoding="utf-8"))
        if journal.get("state") not in ("finished", "received") or journal["result"].get("tree_empty") is not True:
            raise ReservationError("REMOTE_STOP_UNVERIFIED", "Primero acredita la finalización del árbol de procesos.")
        context = {"boot": journal["boot"], "task": journal["task"]}
        for name in ("stdout", "stderr"):
            log = folder / (name + ".jsonl")
            if log.is_file():
                for line in log.read_text(encoding="utf-8").splitlines():
                    self.client.call({**context, "op": "events", "events": [json.loads(line)]})
        self.client.call({**context, "op": "result", "result": journal["result"]})
        self.save(folder / "delivery.json", {**journal, "state": "received"})

    def run(self):
        self.root.mkdir(parents=True, exist_ok=True)
        # A crash leaves this marker and the per-task journal for explicit local
        # recovery. A second instance never takes over by guessing a stale PID.
        lock = self.root / "worker-active.json"
        descriptor = os.open(lock, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        try:
            with os.fdopen(descriptor, "w") as stream:
                stream.write(canonical({"pid": os.getpid(), "boot": self.boot}))
            identity, label, quota = self.account_reader()
            self.client.call({"op": "hello", "boot": self.boot, "identity": identity,
                              "label": label, "quota": quota, "idle": True})
            account_checked = time.monotonic()
            while True:
                if time.monotonic() - account_checked >= 30:
                    identity, label, quota = self.account_reader()
                    self.client.call({"op": "hello", "boot": self.boot, "identity": identity,
                                      "label": label, "quota": quota, "idle": True})
                    account_checked = time.monotonic()
                frame = self.client.call({"op": "poll", "boot": self.boot})
                if frame.get("task"):
                    self.run_task(frame)
                else:
                    time.sleep(1)
        finally:
            # The marker is deliberately retained on failure. It protects work
            # whose process or last delivery has not been reconciled.
            pass


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", required=True)
    parser.add_argument("--run", action="store_true")
    parser.add_argument("--recover-delivery")
    args = parser.parse_args()
    if not args.run and not args.recover_delivery:
        parser.error("Explicit --run is required after pairing authorization")
    config = json.loads(Path(args.config).read_text(encoding="utf-8-sig"))
    dual = config.get("dual_factory", {})
    if dual.get("role") != "worker" or dual.get("team") != "PC2":
        parser.error("The existing launcher must identify PC2 as a worker")
    if args.run and config.get("production_paused", True) is not False:
        parser.error("Production is paused; a separate owner authorization is required before --run")
    from puente import DPAPI
    options = {**dual["worker"], "coordinator_url": dual["coordinator_url"], "codex_executable": config["codex_executable"]}
    key = DPAPI().unprotect(Path(options["key_file"]).read_bytes())
    if len(key) < 32:
        parser.error("Authorized pairing material is required")
    worker = Worker(options, key)
    if args.recover_delivery:
        worker.retry_delivery(args.recover_delivery)
    else:
        worker.run()


if __name__ == "__main__":
    main()
