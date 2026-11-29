"""A harmless real local file, synthetic Codex/external adapters, temporary coordinator only."""
from pathlib import Path
from types import SimpleNamespace
import unittest

import test_factory_missions as fixtures
from factory_missions import MissionRunner


class Services:
    def __init__(self, home):
        self.home, self.external, self.calls, self.checkpoints = Path(home), {}, [], []
        self.test_ok, self.review_ok, self.outcome, self.ambiguous = True, True, "completed", False
        self.cancelled, self.on_execute = False, None

    def prepare(self, lease, card, comments):
        path = self.home / lease.run_id
        path.mkdir()
        return path

    def execute(self, lease, workspace, permit):
        self.calls.append("execute")
        if self.on_execute:
            self.on_execute()
        permit()
        (workspace / "probe.txt").write_text("F02-SMOKE-001 SIMULATION\n", encoding="utf-8")
        return self.outcome

    def tests(self, workspace, permit):
        permit()
        return self.test_ok and (workspace / "probe.txt").read_text() == "F02-SMOKE-001 SIMULATION\n"

    def review(self, workspace, permit):
        permit()
        return self.review_ok and [p.name for p in workspace.iterdir()] == ["probe.txt"]

    def plan(self, effect, workspace):
        return None if effect == "deploy" else {"effect": effect, "sha": "a" * 40}

    def perform(self, effect, plan, workspace, permit):
        permit()
        self.calls.append(effect)
        self.external[effect] = plan
        if effect == "integrate" and self.ambiguous:
            raise ConnectionError("synthetic lost acknowledgement")

    def verify(self, effect, plan, receipt):
        return "verified" if self.external.get(effect) == plan else "unknown"

    def checkpoint(self, lease, phase, evidence):
        self.checkpoints.append((lease, phase, evidence))

    def cancel(self):
        self.cancelled = True


class CycleTests(unittest.TestCase):
    setUp = fixtures.MissionTests.setUp
    connect = fixtures.MissionTests.connect
    enable = fixtures.MissionTests.enable
    code = fixtures.MissionTests.code

    def run_cycle(self, services, quota="available"):
        card, comments, _ = fixtures.fixture_card()
        return MissionRunner(self.core, services).run("F02", "2" * 64, quota, card, comments)

    def test_smoke_cycle_has_real_local_evidence_and_stops_at_check_without_human_qa(self):
        self.enable(); services = Services(self.tmp.name)
        result = self.run_cycle(services)
        self.assertEqual(result["state"], "check")
        self.assertEqual(result["physical_qa"], "pending")
        self.assertEqual(services.calls, ["execute", "integrate", "environment", "comment", "move"])
        self.assertTrue((Path(self.tmp.name) / result["lease"].run_id / "probe.txt").exists())
        self.assertFalse(services.cancelled)

    def test_missing_adapters_and_quota_never_claim_or_execute(self):
        self.enable()
        self.code("MISSION_ADAPTERS_NOT_CONFIGURED", lambda: self.run_cycle(SimpleNamespace()))
        self.code("MISSION_ACCOUNT_OR_QUOTA", lambda: self.run_cycle(Services(self.tmp.name), quota="limited"))
        self.assertEqual(self.core.status()["missions"], [])

    def test_permission_rejection_test_failure_and_main_conflict_never_publish(self):
        for number, (attribute, value, expected) in enumerate([
                ("outcome", "blocked", "MISSION_EXECUTION_NOT_VERIFIED"),
                ("test_ok", False, "MISSION_TESTS_FAILED"),
                ("review_ok", False, "MISSION_SCOPE_OR_MAIN_CONFLICT")]):
            if number:
                lease = services.checkpoints[-1][0]
                self.core.recover(lease, lambda: True, lambda: True)
                self.core.profiles["F02"]["max_attempts"] = 3
            self.enable(); services = Services(self.tmp.name); setattr(services, attribute, value)
            self.code(expected, lambda: self.run_cycle(services))
            self.assertEqual(services.external, {})
            self.assertTrue(services.cancelled)

    def test_network_loss_cancels_owned_execution_and_keeps_a_local_checkpoint(self):
        self.enable(); services = Services(self.tmp.name)
        services.on_execute = lambda: setattr(self, "online", False)
        with self.assertRaises(ConnectionError):
            self.run_cycle(services)
        self.assertTrue(services.cancelled)
        self.assertEqual(services.external, {})
        self.assertEqual(services.checkpoints[-1][1:], ("blocked", "MISSION_OPERATION_UNCERTAIN"))

    def test_ambiguous_external_result_requires_authoritative_reconciliation_not_repeat(self):
        self.enable(); services = Services(self.tmp.name); services.ambiguous = True
        with self.assertRaises(ConnectionError):
            self.run_cycle(services)
        lease = services.checkpoints[-1][0]
        self.code("MISSION_EFFECT_UNCERTAIN", lambda: self.core.recover(lease, lambda: True, lambda: True))
        self.core.reconcile_effect(lease, "integrate", lambda _: "verified" if "integrate" in services.external else "unknown")
        self.core.recover(lease, lambda: True, lambda: True)
        services.ambiguous = False
        self.assertEqual(self.run_cycle(services)["state"], "check")
        self.assertEqual(services.calls.count("integrate"), 1)


if __name__ == "__main__":
    unittest.main()
