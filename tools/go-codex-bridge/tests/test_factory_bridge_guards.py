"""Real bridge/runtime integration with temporary SQLite and no production."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import socket
import tempfile
from threading import Barrier
import unittest
from unittest.mock import Mock, patch

from test_bridge import TestProtector
from puente import Bridge, BridgeError
from factory_reservation import ReservationError
from factory_reservation_runtime import ReservationRuntime
from factory_recovery_report import recovery_report
from remote_panel import RemotePanel
from wheel_effects import WheelEffects


class BridgeReservationTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name)
        source = Path(__file__).resolve().parents[1] / "config.example.json"
        self.config = json.loads(source.read_text(encoding="utf-8-sig"))
        self.config["dual_factory"] = {"role": "coordinator", "team": "PC1",
                                       "coordinator_hostname": socket.gethostname()}
        (self.home / "config.json").write_text(json.dumps(self.config), encoding="utf-8")
        self.bridge = Bridge(self.home, self.home / "private", TestProtector(),
                             Mock(side_effect=AssertionError("external call")),
                             {"windows_sid": "SYNTHETIC"})
        self.runtime = self.bridge.factory.reservation

    def assert_code(self, code, action):
        with self.assertRaises((BridgeError, ReservationError)) as caught:
            action()
        self.assertEqual(caught.exception.code, code)

    def activate(self):
        with self.bridge.db() as db:
            db.execute("BEGIN IMMEDIATE")
            return self.bridge.factory.reserve_local_execution(db)

    def test_direct_launch_worker_write_and_publication_cannot_skip_reservation(self):
        bridge = self.bridge
        self.assert_code("RECOVERY_PENDING", lambda: bridge._launch({}, "approval"))
        self.assert_code("RECOVERY_PENDING", lambda: bridge.run_codex({}))
        self.assert_code("RECOVERY_PENDING", lambda: bridge._write("unknown", "approval"))
        self.assert_code("RECOVERY_PENDING", lambda: bridge.safety._publish({}, "approval"))
        self.assert_code("RECOVERY_PENDING", lambda: WheelEffects(bridge.factory).perform("C", {}, {}, None))
        self.assert_code("RECOVERY_PENDING", lambda: WheelEffects(bridge.factory)._published({}, self.home, sync=True))

    def test_missing_configuration_does_not_allow_a_local_coordinator_start(self):
        self.bridge.config.pop("dual_factory")
        self.assert_code("COORDINATOR_REQUIRED", self.activate)
        self.assert_code("COORDINATOR_REQUIRED", self.bridge.factory.require_local_execution)

    def test_copied_configuration_is_rejected_before_creating_another_queue(self):
        self.config["dual_factory"]["coordinator_hostname"] = "OTHER-COMPUTER"
        home = self.home / "other"
        home.mkdir()
        (home / "config.json").write_text(json.dumps(self.config), encoding="utf-8")
        self.assert_code("COORDINATOR_REQUIRED", lambda: Bridge(home, home / "private", TestProtector()))
        self.assertFalse((home / "estado").exists())

    def test_team_selection_keeps_codex_account_independent_and_pc2_unavailable(self):
        before = json.dumps(self.bridge.config)
        result = RemotePanel(self.bridge).orbit_control("team", {"team": "PC2"}, "owner")
        self.assertEqual(result["selected_team"], "PC2")
        self.assertEqual(json.dumps(self.bridge.config), before)
        self.assert_code("REMOTE_EXECUTOR_UNAVAILABLE", self.activate)
        self.assertEqual(self.runtime.status()["state"], "available")

    def test_existing_metro_block_survives_rejected_activation_and_pause(self):
        with self.bridge.db() as db:
            db.execute("UPDATE wheel_control SET reason='FACTORY_METRO_UNVERIFIED' WHERE id=1")
        self.assert_code("RECOVERY_PENDING", self.activate)
        self.bridge.factory.wheel.activation_failed("RECOVERY_PENDING")
        self.bridge.factory.wheel.pause("OWNER_PAUSED")
        with self.bridge.db() as db:
            self.assertEqual(db.execute("SELECT reason FROM wheel_control WHERE id=1").fetchone()[0],
                             "FACTORY_METRO_UNVERIFIED")

    def test_stop_retains_pending_effects_checkpoint_and_original_block(self):
        self.activate()
        with self.bridge.db() as db:
            db.execute("UPDATE wheel_control SET reason='FACTORY_METRO_UNVERIFIED' WHERE id=1")
            db.execute("INSERT INTO wheel_checkpoints(grant_id,phase,created,snapshot) VALUES('grant','claimed:B','now','PRIVATE')")
            db.execute("INSERT INTO operations(id,action,state,payload) VALUES('effect','push','unknown','PRIVATE')")
        before = recovery_report(self.bridge.database)
        with patch.object(self.bridge.factory.wheel.continuity, "reconcile_published_stale") as reconcile:
            self.bridge.factory.wheel.pause("OWNER_STOPPED")
            self.bridge.factory.pause_on_startup()
            reconcile.assert_not_called()
        self.assertEqual(self.runtime.status()["state"], "stopping")
        restarted = ReservationRuntime(self.bridge)
        self.assertEqual(restarted.status()["state"], "recovery")
        self.assertEqual(recovery_report(self.bridge.database), before)
        self.assertNotIn("PRIVATE", json.dumps(before))
        with self.bridge.db() as db:
            self.assertEqual(db.execute("SELECT reason FROM wheel_control WHERE id=1").fetchone()[0],
                             "FACTORY_METRO_UNVERIFIED")

    def test_stop_needs_supervisor_proof_even_if_database_has_no_live_jobs(self):
        execution = self.activate()
        with self.bridge.db() as db:
            db.execute("INSERT INTO factory_process_runs VALUES('uncertain',?,?,0)",
                       (execution.execution_id, execution.generation))
        self.bridge.factory.wheel.pause("OWNER_STOPPED")
        self.assert_code("STOP_UNVERIFIED", self.runtime.release_stopped)
        self.assert_code("STOP_UNVERIFIED", self.runtime.reconcile_stopped)
        self.assertEqual(self.runtime.status()["state"], "stopping")
        with patch.object(self.bridge, "verify_factory_process_stop", return_value=True, create=True) as verify:
            self.assertTrue(self.runtime.release_stopped())
            verify.assert_called_once()
        self.assertEqual(self.runtime.status()["state"], "available")

    def test_pause_retains_reservation_and_stop_blocks_new_effects(self):
        self.activate()
        self.bridge.factory.wheel.pause("OWNER_PAUSED")
        self.assertEqual(self.runtime.status()["state"], "producing")
        self.assert_code("FACTORY_BUSY", lambda: self.runtime.select("PC2"))
        self.bridge.factory.wheel.pause("OWNER_STOPPED")
        self.assert_code("PRODUCTION_PAUSED", self.bridge.factory.require_local_execution)

    def test_connection_failure_stays_blocked_after_connectivity_returns(self):
        self.activate()
        with patch.object(self.bridge, "db", side_effect=ConnectionError("unavailable")):
            self.assert_code("COORDINATOR_UNAVAILABLE", self.bridge.factory.require_local_execution)
        self.assert_code("COORDINATOR_UNAVAILABLE", self.bridge.factory.require_local_execution)
        self.assert_code("COORDINATOR_UNAVAILABLE", self.activate)
        self.assertTrue(self.runtime.status()["communication_uncertain"])

    def test_generation_ownership_blocks_a_stale_local_executor(self):
        self.activate()
        with self.bridge.db() as db:
            db.execute("UPDATE factory_reservation SET generation=generation+1,team='PC2' WHERE id=1")
        self.assert_code("NOT_EXECUTION_OWNER", self.bridge.factory.require_local_execution)
        self.assert_code("FACTORY_BUSY", lambda: self.runtime.select("PC1"))

    def test_two_simultaneous_activations_share_one_durable_execution(self):
        ready = Barrier(2)

        def start(_):
            ready.wait(timeout=5)
            return self.activate()

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(start, range(2)))
        self.assertEqual(results[0], results[1])
        self.assertEqual(self.runtime.status()["generation"], 1)

    def test_report_cannot_modify_or_leak_checkpoint_contents(self):
        with self.bridge.db() as db:
            db.execute("INSERT INTO operations(id,action,state,payload) VALUES('effect','push','unknown','PRIVATE')")
        before = self.bridge.database.read_bytes()
        report = recovery_report(self.bridge.database)
        self.assertNotIn("PRIVATE", json.dumps(report))
        self.assertEqual(report["operations"], [{"id": "effect", "action": "push", "state": "unknown"}])
        self.assertEqual(self.bridge.database.read_bytes(), before)
