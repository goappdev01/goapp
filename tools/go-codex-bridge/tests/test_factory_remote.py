"""Temporary coordinator/repositories, synthetic pairing and simulated processes."""
import io
import json
from pathlib import Path
import secrets
import threading
import time
import unittest
from unittest.mock import Mock, patch

import test_factory_bridge_guards as fixtures
from factory_remote import signature
from factory_reservation import ReservationError, Execution
from factory_reservation_runtime import ReservationRuntime
from factory_worker import Worker, git, import_result, WorkerClient
from puente import BridgeError, codex_command
from remote_panel import RemotePanel
from types import SimpleNamespace


KEY = b"SYNTHETIC-TEST-PAIRING-KEY-ONLY-0000"
IDENTITY = "a" * 64


class Loopback:
    def __init__(self, hub, key):
        self.hub, self.key = hub, key
        self.fail_heartbeat = False
        self.fail_preparation = False
        self.process_started = False
        self.failure_seen = threading.Event()
        self.on_heartbeat = None

    def call(self, body):
        if body["op"] == "heartbeat":
            if self.fail_preparation or (self.fail_heartbeat and self.process_started):
                self.failure_seen.set()
                raise ConnectionError("simulated network failure")
            if self.on_heartbeat and self.process_started:
                self.on_heartbeat()
                self.on_heartbeat = None
        timestamp, nonce = int(self.hub.clock()), secrets.token_hex(16)
        headers = {"X-GO-Worker-Time": str(timestamp), "X-GO-Worker-Nonce": nonce,
                   "X-GO-Worker-MAC": signature(self.key, timestamp, nonce, body)}
        self.hub.authenticate(headers, body)
        return self.hub.handle(json.loads(json.dumps(body)))


class FakeTree:
    pid = 123456

    def __init__(self, command, *, running=False, **kwargs):
        self.command, self.environment = command, kwargs["env"]
        self.stdin = io.StringIO()
        events = [
            {"type": "thread.started", "thread_id": "11111111-1111-1111-1111-111111111111"},
            {"type": "item.completed", "item": {"type": "command_execution", "command": "synthetic-test", "status": "completed", "exit_code": 0}},
            {"type": "turn.completed"},
        ]
        self.stdout = io.StringIO("".join(json.dumps(item) + "\n" for item in events))
        self.stderr = io.StringIO("")
        self.code = None if running else 0
        self.tree_empty, self.was_stopped = False, False
        workspace = Path(command[command.index("-C") + 1])
        (workspace / "item.txt").write_text("changed\n", encoding="utf-8")
        answer = Path(command[command.index("-o") + 1])
        answer.write_text('GO_BRIDGE_RESULT: {"status":"completed","summary":"Synthetic work"}', encoding="utf-8")

    def poll(self):
        return self.code

    def start_monitor(self):
        pass

    def wait(self):
        self.tree_empty = True
        return self.code

    def stop(self):
        self.was_stopped, self.tree_empty, self.code = True, True, 1


class RemoteTests(unittest.TestCase):
    assert_code = fixtures.BridgeReservationTests.assert_code
    activate = fixtures.BridgeReservationTests.activate

    def setUp(self):
        fixtures.BridgeReservationTests.setUp(self)
        self.now = 1000
        self.hub = self.bridge.workers
        self.hub.clock = lambda: self.now
        self.hub.key_loader = lambda: KEY
        self.client = Loopback(self.hub, KEY)
        self.boot = "b" * 32
        self.hello()

    def hello(self, boot=None, identity=IDENTITY):
        return self.client.call({"op": "hello", "boot": boot or self.boot,
                                 "identity": identity, "label": "synthetic", "idle": True,
                                 "quota": {"state": "available", "windows": []}})

    def remote_activation(self):
        self.bridge.factory.reservation.select("PC2")
        return self.activate()

    def repositories(self):
        repository = self.home / "pc1-repo"
        repository.mkdir()
        git(repository, "init", "-b", "codex/test")
        git(repository, "config", "user.name", "Synthetic")
        git(repository, "config", "user.email", "test@example.invalid")
        git(repository, "config", "core.autocrlf", "false")
        (repository / "item.txt").write_text("original\n", encoding="utf-8")
        git(repository, "add", "item.txt")
        git(repository, "commit", "-m", "synthetic base")
        worker_repo = self.home / "pc2-repo"
        git(repository, "clone", "--local", str(repository), str(worker_repo))
        git(worker_repo, "config", "core.autocrlf", "false")
        git(worker_repo, "remote", "set-url", "origin", "https://github.com/goappdev01/goapp.git")
        git(repository, "remote", "add", "origin", "https://github.com/goappdev01/goapp.git")
        return repository, worker_repo

    def prepared(self, running=False):
        self.remote_activation()
        repository, worker_repo = self.repositories()
        job = "c" * 32
        with self.bridge.db() as db:
            db.execute("INSERT INTO jobs(id,state) VALUES(?,'running')", (job,))
        answer = self.home / "answer.txt"
        command = codex_command("unused-codex", "workspace-write", repository, answer)
        process = self.hub.process({"job": job, "workspace": str(repository)}, command, answer, ["item.txt"])
        process.stdin.write("Synthetic approved task")
        process.stdin.close()
        frame = self.client.call({"op": "poll", "boot": self.boot})
        worker_root = self.home / "worker-worktrees"
        worker_root.mkdir()
        spawned = []

        def spawn(command, **kwargs):
            child = FakeTree(command, running=running, **kwargs)
            spawned.append(child)
            self.client.process_started = True
            return child

        worker = Worker({"workspace_root": str(worker_root), "repository": str(worker_repo),
                         "coordinator_url": "https://synthetic.ts.net/remote/", "codex_executable": "synthetic-codex"},
                        KEY, client=self.client, process_factory=spawn,
                        account_reader=lambda: (IDENTITY, "synthetic", {"state": "available", "windows": []}),
                        dependency_preparer=Mock())
        worker.boot = self.boot
        return process, frame, worker, spawned, repository

    def test_hmac_rejects_bad_key_replay_and_expired_frame(self):
        body = {"op": "poll", "boot": self.boot}
        timestamp, nonce = self.now, "d" * 32
        headers = {"X-GO-Worker-Time": str(timestamp), "X-GO-Worker-Nonce": nonce,
                   "X-GO-Worker-MAC": signature(KEY, timestamp, nonce, body)}
        self.hub.authenticate(headers, body)
        self.assert_code("WORKER_REPLAY", lambda: self.hub.authenticate(headers, body))
        headers["X-GO-Worker-MAC"] = signature(b"wrong-key", timestamp, nonce, body)
        self.assert_code("WORKER_AUTH_REQUIRED", lambda: self.hub.authenticate(headers, body))
        self.now += 61
        headers["X-GO-Worker-MAC"] = signature(KEY, timestamp, nonce, body)
        self.assert_code("WORKER_AUTH_REQUIRED", lambda: self.hub.authenticate(headers, body))

    def test_pc2_uses_the_same_reservation_and_sqlite_start_guards(self):
        execution = self.remote_activation()
        self.assertEqual(execution.team, "PC2")
        with self.bridge.db() as db:
            db.execute("UPDATE wheel_control SET enabled=1 WHERE id=1")
        self.assert_code("FACTORY_BUSY", lambda: self.bridge.factory.reservation.select("PC1"))
        self.bridge.factory.require_local_execution()
        self.assertEqual(self.bridge.codex_account()[0], IDENTITY)

    def test_idle_pc2_restart_cannot_interrupt_an_active_pc1_execution(self):
        self.activate()
        self.hello(boot="9" * 32)
        self.bridge.factory.require_local_execution()
        self.assertEqual(self.bridge.factory.reservation.status()["active_team"], "PC1")

    def test_empty_pc1_execution_has_verified_no_launch_evidence(self):
        self.activate()
        self.bridge.factory.wheel.pause("OWNER_STOPPED")
        self.assertEqual(self.bridge.factory.reservation.status()["state"], "stopping")
        self.assertTrue(self.bridge.factory.reservation.release_stopped())

    def test_older_untracked_execution_cannot_be_released_by_an_absent_pid(self):
        execution = self.activate()
        with self.bridge.db() as db:
            db.execute("DELETE FROM factory_execution_supervision WHERE execution_id=?", (execution.execution_id,))
        self.bridge.factory.wheel.pause("OWNER_STOPPED")
        self.assert_code("STOP_UNVERIFIED", self.bridge.factory.reservation.release_stopped)

    def test_local_resume_requires_a_verified_empty_tree_for_the_same_run(self):
        self.activate()
        payload = {"job": "local-job", "workspace": str(self.home)}
        with patch("factory_process.TreeProcess", return_value=Mock()) as spawn:
            self.bridge.spawn_factory_process(payload, ["synthetic"], {})
            self.assert_code("PROCESS_STOP_UNVERIFIED", lambda: self.bridge.spawn_factory_process(payload, ["synthetic"], {}))
            spawn.call_args.kwargs["on_stopped"]()
            self.bridge.spawn_factory_process(payload, ["synthetic"], {})
            self.assertEqual(spawn.call_count, 2)

    def test_remote_quota_recovery_preserves_the_existing_session_for_review(self):
        self.remote_activation()
        wheel = self.bridge.factory.wheel
        with self.bridge.db() as db:
            db.execute("UPDATE wheel_control SET reason='WHEEL_CODEX_QUOTA',enabled=0")
        with patch.object(wheel, "continuous", return_value=True), patch.object(wheel, "_reconcile_live_quota_failure") as reconcile:
            self.assertFalse(wheel.resume_after_quota())
            reconcile.assert_not_called()

    def test_lost_lease_and_coordinator_restart_retain_owner_and_checkpoint(self):
        execution = self.remote_activation()
        with self.bridge.db() as db:
            db.execute("INSERT INTO wheel_checkpoints(id,grant_id,phase,created,snapshot) VALUES(348,'old','claimed:B','now','PRESERVED')")
            db.execute("INSERT INTO operations(id,action,state,payload) VALUES('old','publish-main','unknown','PRESERVED')")
        self.now += 16
        self.assert_code("COORDINATOR_UNAVAILABLE", self.bridge.factory.require_local_execution)
        self.hello()
        self.assert_code("COORDINATOR_UNAVAILABLE", self.bridge.factory.require_local_execution)
        restarted = ReservationRuntime(self.bridge)
        self.bridge.factory.reservation = restarted
        self.assertEqual(restarted.status()["state"], "recovery")
        with self.bridge.db() as db:
            row = db.execute("SELECT * FROM wheel_checkpoints WHERE id=348").fetchone()
            self.assertEqual(row["snapshot"], "PRESERVED")
            self.assertEqual(db.execute("SELECT execution_id FROM factory_reservation").fetchone()[0], execution.execution_id)
        self.assert_code("EFFECT_UNCERTAIN", restarted.reconcile_stopped)

    def test_clock_moving_backwards_cannot_extend_a_worker_lease(self):
        self.remote_activation()
        self.now -= 60
        self.assert_code("COORDINATOR_UNAVAILABLE", self.bridge.factory.require_local_execution)

    def test_duplicate_poll_does_not_deliver_an_existing_claim_twice(self):
        process, frame, worker, spawned, repository = self.prepared()
        self.assertTrue(frame["task"])
        next_frame = self.client.call({"op": "poll", "boot": self.boot})
        self.assertIsNone(next_frame["task"])
        self.assert_code("REMOTE_JOB_ALREADY_SENT", lambda: self.hub.submit(process.spec, "again"))
        self.assertEqual(spawned, [])

    def test_delivery_results_events_and_patch_application_are_idempotent(self):
        process, frame, worker, spawned, repository = self.prepared()
        worker.run_task(frame)
        self.assertEqual(len(list(process.stdout)), 3)
        self.assertEqual(list(process.stderr), [])
        import factory_worker
        with patch("factory_worker.git", wraps=factory_worker.git) as observed:
            self.assertEqual(process.wait(), 0)
            with self.bridge.db() as db:
                db.execute("UPDATE factory_remote_tasks SET state='applying' WHERE id=?", (frame["task"],))
            self.assertEqual(process.wait(), 0)
            applied = [call for call in observed.call_args_list if "--intent-to-add" in call.args]
            self.assertEqual(len(applied), 1)
        self.assertEqual((repository / "item.txt").read_text(), "changed\n")
        worker.retry_delivery(worker.root / frame["task"])
        changed = json.loads((worker.root / frame["task"] / "delivery.json").read_text())["result"]
        changed["answer"] = "different"
        self.assert_code("REMOTE_RESULT_CHANGED", lambda: self.client.call(
            {"op": "result", "boot": self.boot, "task": frame["task"], "result": changed}))
        self.assertEqual(len(spawned), 1)
        self.assertTrue(spawned[0].tree_empty)
        self.assertNotIn(KEY.decode(), json.dumps(spawned[0].environment))
        self.assert_code("REMOTE_TASK_ALREADY_EXISTS", lambda: worker.run_task(frame))
        self.assertEqual(len(spawned), 1)

    def test_network_loss_stops_tree_and_preserves_remote_work_without_import(self):
        process, frame, worker, spawned, repository = self.prepared(running=True)
        self.client.fail_heartbeat = True
        worker.run_task(frame)
        self.assertTrue(spawned[0].was_stopped)
        self.assertTrue(spawned[0].tree_empty)
        self.assertEqual((repository / "item.txt").read_text(), "original\n")
        journal = json.loads((worker.root / frame["task"] / "delivery.json").read_text())
        self.assertTrue(journal["result"]["interrupted"])
        self.assertIn("changed", journal["result"]["patch"])
        self.assertEqual(self.bridge.factory.reservation.status()["state"], "recovery")
        self.assert_code("REMOTE_INTERRUPTED", process.wait)

    def test_owner_stop_waits_for_worker_tree_receipt(self):
        process, frame, worker, spawned, repository = self.prepared(running=True)
        self.client.on_heartbeat = lambda: self.bridge.factory.wheel.pause("OWNER_STOPPED")
        worker.run_task(frame)
        self.assertTrue(spawned[0].was_stopped)
        self.assert_code("FACTORY_BUSY", lambda: self.bridge.factory.reservation.select("PC1"))
        with self.bridge.db() as db:
            row = dict(db.execute("SELECT * FROM factory_reservation").fetchone())
        self.assertTrue(self.hub.stopped(row))
        self.assert_code("WORKER_STILL_ACTIVE", self.bridge.factory.reservation.reconcile_stopped)

    def test_applied_receipt_can_be_reconciled_after_restart_without_rerun(self):
        process, frame, worker, spawned, repository = self.prepared()
        worker.run_task(frame)
        process.wait()
        self.bridge.factory.wheel.pause("OWNER_STOPPED")
        with self.bridge.db() as db:
            db.execute("INSERT INTO wheel_checkpoints(grant_id,phase,created,snapshot) VALUES('grant','verified:A','now','preserved')")
        runtime = ReservationRuntime(self.bridge)
        self.bridge.factory.reservation = runtime
        self.bridge.recover_interrupted()
        self.assertEqual(runtime.reconcile_stopped()["state"], "available")
        self.assertEqual(len(spawned), 1)
        self.assertEqual((repository / "item.txt").read_text(), "changed\n")

    def test_interrupted_delivery_is_preserved_and_prevents_reservation_release(self):
        process, frame, worker, spawned, repository = self.prepared(running=True)
        self.client.fail_heartbeat = True
        worker.run_task(frame)
        with self.bridge.db() as db:
            db.execute("INSERT INTO wheel_checkpoints(grant_id,phase,created,snapshot) VALUES('grant','verified:A','now','preserved')")
        self.bridge.recover_interrupted()
        self.assert_code("STOP_UNVERIFIED", self.bridge.factory.reservation.reconcile_stopped)
        self.assertEqual((repository / "item.txt").read_text(), "original\n")

    def test_changed_account_cannot_start_a_process(self):
        process, frame, worker, spawned, repository = self.prepared()
        worker.account_reader = lambda: ("e" * 64, "synthetic", {})
        self.assert_code("WORKER_ACCOUNT_CHANGED", lambda: worker.run_task(frame))
        self.assertEqual(spawned, [])

    def test_foreign_local_changes_are_preserved_on_result_import(self):
        process, frame, worker, spawned, repository = self.prepared()
        worker.run_task(frame)
        (repository / "item.txt").write_text("other agent\n")
        self.assert_code("REMOTE_WORKSPACE_DIRTY", process.wait)
        self.assertEqual((repository / "item.txt").read_text(), "other agent\n")
        self.assertEqual(self.bridge.factory.reservation.status()["state"], "recovery")

    def test_old_result_cannot_apply_after_execution_generation_changes(self):
        process, frame, worker, spawned, repository = self.prepared()
        worker.run_task(frame)
        with self.bridge.db() as db:
            db.execute("UPDATE factory_reservation SET generation=generation+1 WHERE id=1")
        runtime = self.bridge.factory.reservation
        runtime.execution = Execution("PC2", runtime.execution.execution_id, runtime.execution.generation + 1)
        self.assert_code("NOT_EXECUTION_OWNER", process.wait)
        self.assertEqual((repository / "item.txt").read_text(), "original\n")

    def test_out_of_scope_patch_is_preserved_without_import(self):
        process, frame, worker, spawned, repository = self.prepared()
        worker.run_task(frame)
        with self.bridge.db() as db:
            row = dict(db.execute("SELECT * FROM factory_remote_tasks").fetchone())
        result = json.loads(row["result"])
        result["patch"] = result["patch"].replace("item.txt", "outside.txt")
        self.assert_code("REMOTE_PATCH_SCOPE", lambda: import_result(self.hub, row, process.spec, result))
        self.assertFalse((repository / "outside.txt").exists())

    def test_input_failure_stops_the_child_tree(self):
        process, frame, worker, spawned, repository = self.prepared()
        original = worker.process_factory

        def spawn(command, **kwargs):
            child = original(command, **kwargs)
            child.stdin = Mock()
            child.stdin.write.side_effect = OSError("simulated stdin failure")
            return child

        worker.process_factory = spawn
        worker.run_task(frame)
        self.assertTrue(spawned[0].was_stopped)
        self.assertEqual((repository / "item.txt").read_text(), "original\n")

    def test_blocked_stdin_does_not_block_the_network_stop_watchdog(self):
        process, frame, worker, spawned, repository = self.prepared(running=True)
        original = worker.process_factory
        released = threading.Event()

        def spawn(command, **kwargs):
            child = original(command, **kwargs)
            child.stdin = Mock()
            child.stdin.write.side_effect = lambda _: released.wait(timeout=5)
            stop = child.stop

            def release_and_stop():
                released.set()
                stop()

            child.stop = release_and_stop
            return child

        worker.process_factory = spawn
        self.client.fail_heartbeat = True
        worker.run_task(frame)
        self.assertTrue(released.is_set())
        self.assertTrue(spawned[0].tree_empty)

    def test_network_loss_during_preparation_prevents_cli_start(self):
        process, frame, worker, spawned, repository = self.prepared()
        self.client.fail_preparation = True
        worker.dependency_preparer = lambda *_: self.client.failure_seen.wait(timeout=3)
        self.assert_code("REMOTE_START_DENIED", lambda: worker.run_task(frame))
        self.assertEqual(spawned, [])

    def test_invalid_stop_proof_and_missing_events_do_not_finish_a_task(self):
        process, frame, worker, spawned, repository = self.prepared()
        context = {"boot": self.boot, "task": frame["task"]}
        self.client.call({**context, "op": "permit"})
        result = {"exit_code": 0, "tree_empty": False, "counts": {"stdout": 0, "stderr": 0}}
        self.assert_code("REMOTE_STOP_UNVERIFIED", lambda: self.client.call({**context, "op": "result", "result": result}))
        result["tree_empty"] = True
        result["counts"]["stdout"] = 1
        self.assert_code("REMOTE_EVENT_GAP", lambda: self.client.call({**context, "op": "result", "result": result}))
        with self.bridge.db() as db:
            self.assertIsNone(db.execute("SELECT result FROM factory_remote_tasks").fetchone()[0])

    def test_worker_url_rejects_external_or_unencrypted_endpoints(self):
        for url in ("http://synthetic.ts.net/remote/", "https://example.com/remote/", "https://user:secret@synthetic.ts.net/remote/"):
            self.assert_code("WORKER_URL_INVALID", lambda: WorkerClient(url, KEY))

    def test_existing_private_http_route_requires_owner_proxy_and_worker_signature(self):
        panel = RemotePanel(self.bridge)
        panel.config = {"hostname": "synthetic.ts.net", "owner_hash": self.bridge.sign({"tailnet_owner": "owner@synthetic.test"})}
        body = {"op": "hello", "boot": self.boot, "identity": IDENTITY, "label": "synthetic", "idle": True}
        raw = json.dumps(body).encode()
        nonce = "f" * 32
        headers = {"Host": "synthetic.ts.net", "X-Forwarded-Proto": "https",
                   "Tailscale-User-Login": "owner@synthetic.test", "Content-Length": str(len(raw)),
                   "X-GO-Worker-Time": str(self.now), "X-GO-Worker-Nonce": nonce,
                   "X-GO-Worker-MAC": signature(KEY, self.now, nonce, body)}

        def handler(peer):
            return SimpleNamespace(path="/remote/worker", command="POST", client_address=(peer, 1234),
                                   headers=headers, rfile=io.BytesIO(raw), wfile=io.BytesIO(),
                                   send_response=Mock(), send_header=Mock(), end_headers=Mock())

        request = handler("10.0.0.1")
        self.assert_code("REMOTE_PROXY_REQUIRED", lambda: panel.handle(request, None, None))
        request = handler("127.0.0.1")
        panel.handle(request, None, None)
        self.assertTrue(json.loads(request.wfile.getvalue())["registered"])
        request = handler("127.0.0.1")
        self.assert_code("WORKER_REPLAY", lambda: panel.handle(request, None, None))

    def test_account_login_for_pc2_cannot_open_a_pc1_login_process(self):
        self.bridge.factory.reservation.select("PC2")
        with patch("subprocess.Popen") as spawn:
            # change_account rejects before importing or starting the local CLI.
            self.assert_code("REMOTE_ACCOUNT_LOGIN_REQUIRED", RemotePanel(self.bridge).change_account)
            spawn.assert_not_called()

    def test_normal_bridge_launch_routes_pc2_and_classifies_the_returned_result(self):
        self.remote_activation()
        repository, worker_repo = self.repositories()
        self.bridge.config["agents"]["4"].update(enabled=True, sandbox="workspace-write", workspace=str(repository))
        self.bridge.owner_confirmation = lambda *_: True
        job = self.bridge.prepare_text("Synthetic authorized implementation", "4")
        terms = {"allowed_files": ["item.txt"], "test_files": [], "cli_settings": {}}
        with self.bridge.db() as db:
            db.execute("INSERT INTO factory_attempts(card_id,attempt,title,instruction_sha,state,job_id,before_sha) VALUES('card',1,'synthetic',?,'prepared',?,?)",
                       (job["data"]["instruction_sha256"], job["id"], git(repository, "rev-parse", "HEAD").strip()))
            db.execute("INSERT INTO wheel_grants VALUES('card',1,'grant',?,'synthetic','working',NULL)", (json.dumps(terms),))
        root = self.home / "normal-worker"
        root.mkdir()
        worker = Worker({"workspace_root": str(root), "repository": str(worker_repo),
                         "coordinator_url": "https://synthetic.ts.net/remote/", "codex_executable": "synthetic"},
                        KEY, client=self.client, process_factory=FakeTree,
                        account_reader=lambda: (IDENTITY, "synthetic", {}), dependency_preparer=Mock())
        worker.boot = self.boot
        state = {"git": True, "head": git(repository, "rev-parse", "HEAD").strip(),
                 "origin_main": git(repository, "rev-parse", "HEAD").strip(), "tracked_dirty": False}
        failures = []
        with patch.object(self.bridge, "git_state", return_value=state):
            payload = self.bridge.execution_payload(job["id"])
            approval = self.bridge.approve("execute", payload, "local-panel-owner")

            def launch():
                try:
                    self.bridge.launch(payload, approval, background=False)
                except Exception as error:
                    failures.append(error)

            thread = threading.Thread(target=launch, daemon=True)
            thread.start()
            deadline = time.monotonic() + 8
            frame = {}
            while time.monotonic() < deadline:
                frame = self.client.call({"op": "poll", "boot": self.boot})
                if frame.get("task") or failures:
                    break
                time.sleep(0.05)
            self.assertFalse(failures, failures)
            self.assertTrue(frame.get("task"))
            worker.run_task(frame)
            thread.join(timeout=8)
            self.assertFalse(thread.is_alive())
            self.assertFalse(failures, failures)
        completed = self.bridge.job(job["id"])
        self.assertEqual(completed["state"], "completed", completed.get("result"))
        self.assertEqual((repository / "item.txt").read_text(), "changed\n")
        self.assertEqual(completed["result"]["successful_commands"], 1)
        with self.bridge.db() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM factory_remote_tasks").fetchone()[0], 1)

    def test_existing_worker_marker_blocks_a_second_instance_before_contact(self):
        root = self.home / "worker"
        root.mkdir()
        (root / "worker-active.json").write_text("preserved")
        client = Mock()
        worker = Worker({"workspace_root": str(root), "repository": str(self.home),
                         "coordinator_url": "https://synthetic.ts.net/remote/", "codex_executable": "synthetic"},
                        KEY, client=client)
        with self.assertRaises(FileExistsError):
            worker.run()
        client.call.assert_not_called()


class ProcessSupervisionTests(unittest.TestCase):
    def test_child_is_suspended_until_assigned_and_stop_covers_descendants(self):
        from factory_process import TreeProcess
        events = []

        class Job:
            def assign_and_resume(self, child):
                events.append("assign-resume")
            def empty(self):
                return "terminate-tree" in events
            def terminate(self):
                events.append("terminate-tree")
            def close(self):
                events.append("close")

        child = Mock(pid=42, stdin=None, stdout=None, stderr=None)
        child.wait.return_value = 0

        def popen(command, **kwargs):
            self.assertTrue(kwargs["creationflags"] & 4)
            events.append("spawn-suspended")
            return child

        process = TreeProcess(["synthetic"], popen=popen, job_factory=Job,
                              on_stopped=lambda: events.append("verified"))
        process.wait()
        self.assertEqual(events, ["spawn-suspended", "assign-resume", "terminate-tree", "verified", "close"])
        self.assertTrue(process.tree_empty)

    def test_failed_job_assignment_kills_the_suspended_child(self):
        from factory_process import TreeProcess
        job, child = Mock(), Mock()
        job.assign_and_resume.side_effect = OSError("simulated Windows refusal")
        with self.assertRaises(OSError):
            TreeProcess(["synthetic"], job_factory=lambda: job, popen=lambda *args, **kwargs: child)
        child.kill.assert_called_once()
        job.close.assert_called_once()

    def test_unverified_descendants_never_produce_stop_evidence(self):
        from factory_process import TreeProcess
        job, child, proof = Mock(), Mock(), Mock()
        job.empty.side_effect = OSError("query failed")
        child.wait.return_value = 0
        process = TreeProcess(["synthetic"], job_factory=lambda: job,
                              popen=lambda *args, **kwargs: child, on_stopped=proof)
        with self.assertRaises(OSError):
            process.wait()
        self.assertFalse(process.tree_empty)
        proof.assert_not_called()
