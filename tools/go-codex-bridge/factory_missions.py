"""Versioned mission leases in the existing coordinator DB; no server or production on import.

Only an authenticated coordinator may supply profiles, Trello facts and reconciliation.
Workers never open this SQLite file remotely. This does not replace the legacy queue.
"""
from dataclasses import dataclass
import hashlib
import json
import re
import time
import threading
from uuid import uuid4

from factory_reservation import ReservationError

PROTOCOL = "go-factory-missions/1"
PHASES = ("assigned", "execution", "tests", "publication", "check", "completed")
SHARED_RESOURCES = ("git:goapp:main", "supabase:goapp:migrations", "railway:goapp:production")
HEX = re.compile(r"^[a-f0-9]{64}$")


def fail(code):
    raise ReservationError(code, code)  # No remote text, commands or credentials in errors.


@dataclass(frozen=True)
class MissionLease:
    key: str
    factory_id: str
    run_id: str
    fence: int


def instruction_version(card, comments, profile):
    """Owner-approved allowlist is authoritative, never text in the card or its title."""
    if (card.get("idBoard") != profile["board_id"] or card.get("idList") != profile["list_id"]
            or card.get("desc", "").strip() or card.get("closed") is not False
            or card.get("id") not in profile["allowed_cards"] or len(comments) != 1):
        fail("MISSION_QUEUE_NOT_AUTHORIZED")
    comment = comments[0]
    if (comment.get("type") != "commentCard" or comment.get("idMemberCreator") != profile["trello_owner_id"]
            or comment.get("data", {}).get("card", {}).get("id") != card["id"]
            or not isinstance(comment.get("data", {}).get("text"), str) or not comment["data"]["text"].strip()):
        fail("MISSION_PROVENANCE_INVALID")
    envelope = {"card": card["id"], "board": card["idBoard"], "list": card["idList"],
                "comment": comment.get("id"), "author": comment["idMemberCreator"],
                "text": comment["data"]["text"], "date": comment.get("date")}
    version = hashlib.sha256(json.dumps(envelope, sort_keys=True, ensure_ascii=False,
                                       separators=(",", ":")).encode()).hexdigest()
    if profile["allowed_cards"][card["id"]] != version:
        fail("MISSION_VERSION_NOT_AUTHORIZED")
    return version


class MissionCoordinator:
    def __init__(self, connect, profiles=None, clock=time.time, lease_seconds=30):
        self.connect, self.profiles, self.clock = connect, profiles or {}, clock
        if not 5 <= lease_seconds <= 120:
            fail("MISSION_LEASE_INVALID")
        self.ttl = lease_seconds

    def initialize(self):
        with self.connect() as db:
            db.executescript("""
            CREATE TABLE IF NOT EXISTS factory_mission_control(id INTEGER PRIMARY KEY CHECK(id=1),paused INTEGER NOT NULL);
            INSERT OR IGNORE INTO factory_mission_control VALUES(1,1);
            CREATE TABLE IF NOT EXISTS factory_missions(
                key TEXT PRIMARY KEY,card_id TEXT NOT NULL,version TEXT NOT NULL,state TEXT NOT NULL,
                factory_id TEXT,run_id TEXT,fence INTEGER NOT NULL DEFAULT 0,expires REAL,
                heartbeat REAL,started REAL,attempts INTEGER NOT NULL DEFAULT 0,reason TEXT,account_sha256 TEXT NOT NULL,
                UNIQUE(card_id,version));
            CREATE TABLE IF NOT EXISTS factory_mission_resources(
                name TEXT PRIMARY KEY,generation INTEGER NOT NULL,key TEXT,run_id TEXT,fence INTEGER);
            CREATE TABLE IF NOT EXISTS factory_mission_effects(
                id TEXT PRIMARY KEY,key TEXT NOT NULL,fingerprint TEXT NOT NULL,state TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS factory_mission_audit(
                seq INTEGER PRIMARY KEY,at REAL NOT NULL,key TEXT,factory_id TEXT,code TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS factory_mission_pauses(factory_id TEXT PRIMARY KEY,paused INTEGER NOT NULL);
            """)
            if "account_sha256" not in {row[1] for row in db.execute("PRAGMA table_info(factory_missions)")}:
                db.execute("ALTER TABLE factory_missions ADD COLUMN account_sha256 TEXT NOT NULL DEFAULT ''")

    def _event(self, db, lease, code):
        if not re.fullmatch(r"[A-Z_]{1,80}", code):
            fail("MISSION_EVENT_INVALID")
        db.execute("INSERT INTO factory_mission_audit(at,key,factory_id,code) VALUES(?,?,?,?)",
                   (self.clock(), lease.key if lease else None, lease.factory_id if lease else None, code))

    def pause(self, factory_id=None, *, paused=True, authorize=None):
        if type(paused) is not bool:
            fail("MISSION_PAUSE_INVALID")
        if not paused and (authorize is None or authorize() is not True):
            fail("MISSION_START_NOT_AUTHORIZED")
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            if factory_id is None:
                db.execute("UPDATE factory_mission_control SET paused=? WHERE id=1", (int(paused),))
            else:
                self._profile(factory_id)
                db.execute("INSERT OR REPLACE INTO factory_mission_pauses VALUES(?,?)", (factory_id, int(paused)))
            self._event(db, None, "PAUSED" if paused else "EXPLICITLY_ENABLED")

    def recover_on_startup(self):
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("UPDATE factory_mission_control SET paused=1 WHERE id=1")
            db.execute("UPDATE factory_missions SET state='blocked',reason='RESTART_REQUIRES_REVIEW' "
                       "WHERE state NOT IN ('completed','check','blocked')")
            self._event(db, None, "RESTART_PAUSED")

    def _profile(self, factory_id):
        p = self.profiles.get(factory_id)
        if (factory_id not in ("F01", "F02") or not isinstance(p, dict)
                or p.get("pc") != {"F01": "PC1", "F02": "PC2"}[factory_id]
                or not isinstance(p.get("account_sha256"), str) or not HEX.fullmatch(p["account_sha256"])
                or any(not isinstance(p.get(field), str) or not re.fullmatch(r"[a-f0-9]{24}", p[field])
                       for field in ("board_id", "list_id", "trello_owner_id"))
                or not isinstance(p.get("allowed_cards"), dict)
                or type(p.get("max_attempts")) is not int or not 1 <= p["max_attempts"] <= 3
                or type(p.get("max_seconds")) is not int or not 5 <= p["max_seconds"] <= 7200):
            fail("MISSION_PROFILE_REQUIRED")
        return p

    def _running(self, db, factory_id):
        p = self._profile(factory_id)
        global_pause = db.execute("SELECT paused FROM factory_mission_control WHERE id=1").fetchone()
        local_pause = db.execute("SELECT paused FROM factory_mission_pauses WHERE factory_id=?", (factory_id,)).fetchone()
        if p.get("enabled") is not True or not global_pause or global_pause[0] or local_pause and local_pause[0]:
            fail("MISSION_PAUSED")
        return p

    def _owned(self, db, lease, *, active=True):
        row = db.execute("SELECT * FROM factory_missions WHERE key=?", (lease.key,)).fetchone()
        if not row or (row["factory_id"], row["run_id"], row["fence"]) != (lease.factory_id, lease.run_id, lease.fence):
            fail("MISSION_STALE_FENCE")
        if active:
            p = self._running(db, lease.factory_id)
            if row["account_sha256"] != p["account_sha256"]:
                fail("MISSION_ACCOUNT_CHANGED")
            now = self.clock()
            if (row["state"] not in PHASES[:-2] or now < row["heartbeat"] or now >= row["expires"]
                    or now - row["started"] >= p["max_seconds"]):
                fail("MISSION_LEASE_LOST")
        return row

    def claim(self, factory_id, account_sha256, quota, card, comments):
        p = self._profile(factory_id)
        if account_sha256 != p["account_sha256"] or quota != "available":
            fail("MISSION_ACCOUNT_OR_QUOTA")
        version = instruction_version(card, comments, p)
        key = hashlib.sha256((card["id"] + ":" + version).encode()).hexdigest()
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            self._running(db, factory_id)
            if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='factory_reservation'").fetchone():
                legacy = db.execute("SELECT state FROM factory_reservation WHERE id=1").fetchone()
                if not legacy or legacy["state"] != "available":
                    fail("MISSION_LEGACY_ACTIVE_OR_RECOVERY")
            row = db.execute("SELECT * FROM factory_missions WHERE key=?", (key,)).fetchone()
            if row and row["state"] != "pending":
                fail("MISSION_ALREADY_ASSIGNED_OR_REVIEW")
            if row and row["attempts"] >= p["max_attempts"]:
                fail("MISSION_RETRIES_EXHAUSTED")
            if db.execute("SELECT 1 FROM factory_missions WHERE card_id=? AND key<>? "
                          "AND state NOT IN ('completed','check')", (card["id"], key)).fetchone():
                fail("MISSION_CARD_BUSY")
            fence = row["fence"] + 1 if row else 1
            lease = MissionLease(key, factory_id, uuid4().hex, fence)
            now = self.clock()
            db.execute("INSERT INTO factory_missions VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) "
                       "ON CONFLICT(key) DO UPDATE SET state=excluded.state,factory_id=excluded.factory_id,"
                       "run_id=excluded.run_id,fence=excluded.fence,expires=excluded.expires,heartbeat=excluded.heartbeat,"
                       "started=excluded.started,attempts=factory_missions.attempts+1,reason=NULL,account_sha256=excluded.account_sha256",
                       (key, card["id"], version, "assigned", factory_id, lease.run_id, fence,
                        now + self.ttl, now, now, 1, None, account_sha256))
            self._event(db, lease, "ASSIGNED")
            return lease

    def heartbeat(self, lease):
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            self._owned(db, lease)
            db.execute("UPDATE factory_missions SET expires=?,heartbeat=? WHERE key=?",
                       (self.clock() + self.ttl, self.clock(), lease.key))

    def resources(self, lease, names):
        if not names or any(name not in SHARED_RESOURCES for name in names):
            fail("MISSION_RESOURCE_INVALID")
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            self._owned(db, lease)
            for name in sorted(set(names)):
                row = db.execute("SELECT * FROM factory_mission_resources WHERE name=?", (name,)).fetchone()
                if row and row["key"] is not None and (row["key"], row["run_id"], row["fence"]) != (lease.key, lease.run_id, lease.fence):
                    fail("MISSION_RESOURCE_BUSY")  # Expiration alone never proves another process has stopped.
                if not row or row["key"] is None:
                    generation = row["generation"] + 1 if row else 1
                    db.execute("INSERT OR REPLACE INTO factory_mission_resources VALUES(?,?,?,?,?)",
                               (name, generation, lease.key, lease.run_id, lease.fence))

    def transition(self, lease, phase, *, tests_ok=False, review_ok=False, human_accept=False):
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            row = self._owned(db, lease, active=phase != "completed")
            if phase not in PHASES or row["state"] not in PHASES or PHASES.index(phase) != PHASES.index(row["state"]) + 1:
                fail("MISSION_PHASE_INVALID")
            if phase == "completed" and human_accept is not True:
                fail("MISSION_HUMAN_ACCEPTANCE_REQUIRED")
            if phase == "publication":
                if tests_ok is not True or review_ok is not True:
                    fail("MISSION_TEST_OR_SCOPE_REVIEW_REQUIRED")
                for name in SHARED_RESOURCES:
                    resource = db.execute("SELECT * FROM factory_mission_resources WHERE name=?", (name,)).fetchone()
                    if not resource or (resource["key"], resource["run_id"], resource["fence"]) != (lease.key, lease.run_id, lease.fence):
                        fail("MISSION_RESOURCE_REQUIRED")
            if phase in ("check", "completed") and db.execute(
                    "SELECT 1 FROM factory_mission_effects WHERE key=? AND state='uncertain'", (lease.key,)).fetchone():
                fail("MISSION_EFFECT_UNCERTAIN")
            db.execute("UPDATE factory_missions SET state=? WHERE key=?", (phase, lease.key))
            if phase == "check":
                db.execute("UPDATE factory_mission_resources SET key=NULL,run_id=NULL,fence=NULL WHERE key=?", (lease.key,))
            self._event(db, lease, phase.upper())

    def effect(self, lease, name, fingerprint):
        if not re.fullmatch(r"[a-z][a-z0-9_-]{0,40}", name) or not HEX.fullmatch(fingerprint):
            fail("MISSION_EFFECT_INVALID")
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            row = self._owned(db, lease)
            if row["state"] != "publication":
                fail("MISSION_PUBLICATION_REQUIRED")
            identifier = lease.key + ":" + name
            previous = db.execute("SELECT * FROM factory_mission_effects WHERE id=?", (identifier,)).fetchone()
            if previous:
                if previous["fingerprint"] != fingerprint:
                    fail("MISSION_EFFECT_CHANGED")
                if previous["state"] == "uncertain":
                    fail("MISSION_EFFECT_UNCERTAIN")
                if previous["state"] == "verified":
                    return False
            db.execute("INSERT OR REPLACE INTO factory_mission_effects VALUES(?,?,?,'uncertain')",
                       (identifier, lease.key, fingerprint))
            return True

    def reconcile_effect(self, lease, name, authoritative_read):
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            self._owned(db, lease, active=False)
            identifier = lease.key + ":" + name
            row = db.execute("SELECT * FROM factory_mission_effects WHERE id=? AND state='uncertain'", (identifier,)).fetchone()
            if not row:
                fail("MISSION_EFFECT_NOT_FOUND")
            result = authoritative_read(dict(row))
            if result not in ("verified", "absent"):
                fail("MISSION_EFFECT_UNCERTAIN")
            db.execute("UPDATE factory_mission_effects SET state=? WHERE id=?", (result, identifier))
            self._event(db, lease, "EFFECT_RECONCILED")

    def block(self, lease, code):
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            self._owned(db, lease, active=False)
            self._event(db, lease, code)
            db.execute("UPDATE factory_missions SET state='blocked',reason=? WHERE key=?", (code, lease.key))

    def recover(self, lease, verify_stopped, authorize):
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            row = self._owned(db, lease, active=False)
            if row["state"] in ("check", "completed") or authorize() is not True or verify_stopped() is not True:
                fail("MISSION_RECOVERY_NOT_VERIFIED")
            if db.execute("SELECT 1 FROM factory_mission_effects WHERE key=? AND state='uncertain'", (lease.key,)).fetchone():
                fail("MISSION_EFFECT_UNCERTAIN")
            db.execute("UPDATE factory_missions SET state='pending',run_id=NULL,expires=NULL,reason=NULL WHERE key=?", (lease.key,))
            db.execute("UPDATE factory_mission_resources SET key=NULL,run_id=NULL,fence=NULL WHERE key=?", (lease.key,))
            self._event(db, lease, "RECOVERED_PAUSED")

    def status(self):
        with self.connect() as db:
            return {"protocol": PROTOCOL, "paused": bool(db.execute("SELECT paused FROM factory_mission_control WHERE id=1").fetchone()[0]),
                    "missions": [dict(row) for row in db.execute("SELECT key,factory_id,state,fence,expires,reason FROM factory_missions ORDER BY key")]}


class MissionRunner:
    """One cycle for F01/F02, delegating effects to existing, explicitly provisioned adapters.

    No default production adapters: absence is a blocker BEFORE claiming work. An adapter
    is trusted application code, never commands/URLs/permissions taken from Trello text.
    The real worker keeps its TreeProcess stop proof and its private recovery journal.
    """
    def __init__(self, coordinator, services):
        self.core, self.services = coordinator, services

    def run(self, factory_id, account, quota, card, comments):
        services = self.services
        names = ("prepare", "execute", "tests", "review", "plan", "perform", "verify", "cancel", "checkpoint")
        if any(not callable(getattr(services, name, None)) for name in names):
            fail("MISSION_ADAPTERS_NOT_CONFIGURED")
        lease = self.core.claim(factory_id, account, quota, card, comments)
        stop, lost = threading.Event(), threading.Event()
        def heartbeat():
            while not stop.wait(self.core.ttl / 3):
                try:
                    self.core.heartbeat(lease)
                except Exception:
                    lost.set()
                    services.cancel()  # Existing supervisor must verify the complete owned process tree.
                    return
        thread = threading.Thread(target=heartbeat, daemon=True)
        thread.start()
        phase = "assigned"
        def permit():
            if lost.is_set():
                fail("COORDINATOR_UNAVAILABLE")
            self.core.heartbeat(lease)
        try:
            permit(); workspace = services.prepare(lease, card, comments)
            self.core.transition(lease, "execution"); phase = "execution"
            outcome = services.execute(lease, workspace, permit)
            permit()
            if outcome != "completed":
                fail("MISSION_EXECUTION_NOT_VERIFIED")
            self.core.transition(lease, "tests"); phase = "tests"
            if services.tests(workspace, permit) is not True:
                fail("MISSION_TESTS_FAILED")
            if services.review(workspace, permit) is not True:
                fail("MISSION_SCOPE_OR_MAIN_CONFLICT")
            permit(); self.core.resources(lease, SHARED_RESOURCES)
            self.core.transition(lease, "publication", tests_ok=True, review_ok=True); phase = "publication"
            # Deploy may return None only when existing artifacts already match or it does not apply.
            for effect in ("integrate", "deploy", "environment", "comment", "move"):
                permit()
                plan = services.plan(effect, workspace)
                if plan is None:
                    if effect != "deploy":
                        fail("MISSION_EFFECT_PLAN_REQUIRED")
                    continue
                fingerprint = hashlib.sha256(json.dumps(plan, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
                if self.core.effect(lease, effect, fingerprint):
                    permit(); services.perform(effect, plan, workspace, permit)
                    self.core.reconcile_effect(lease, effect, lambda receipt: services.verify(effect, plan, receipt))
                services.checkpoint(lease, phase, effect)  # Adapter stores sanitized evidence/real SHA in the existing journal.
            permit(); self.core.transition(lease, "check")
            services.checkpoint(lease, "check", "PHYSICAL_QA_PENDING")
            return {"state": "check", "lease": lease, "physical_qa": "pending"}
        except Exception as error:
            code = error.code if isinstance(error, ReservationError) else "MISSION_OPERATION_UNCERTAIN"
            if not isinstance(code, str) or not re.fullmatch(r"[A-Z_]{1,80}", code):
                code = "MISSION_OPERATION_UNCERTAIN"
            try:
                self.core.block(lease, code)
            except Exception:
                pass  # The worker's durable journal retains the unacknowledged state; never reclaims automatically.
            services.checkpoint(lease, "blocked", code)
            services.cancel()
            raise
        finally:
            stop.set(); thread.join(timeout=5)
