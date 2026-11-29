import hashlib
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest
import zipfile
from contextlib import closing
import sys
import subprocess
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from factory_f02 import inventory, package, smoke_codex, ROOT, VERSION


class RecoveryToolsTests(unittest.TestCase):
    def test_missing_original_config_never_initializes_a_replacement(self):
        with tempfile.TemporaryDirectory() as folder:
            home = Path(folder) / "original-not-found"
            result = inventory(home)
            self.assertFalse(result["production_started"])
            self.assertIn("ORIGINAL_CONFIG_MISSING", result["blockers"])
            self.assertFalse(home.exists())

    def test_inventory_is_read_only_and_never_prints_secrets(self):
        with tempfile.TemporaryDirectory() as folder:
            home = Path(folder); (home / "estado").mkdir()
            (home / "config.json").write_text(json.dumps({"client_secret": "SYNTHETIC-DO-NOT-OUTPUT", "dual_factory": {"role": "worker", "team": "PC2"}}))
            database = home / "estado/coordinador.sqlite3"
            with closing(sqlite3.connect(database)) as db:
                db.execute("CREATE TABLE fixture(id INTEGER)")
                db.commit()
            before = hashlib.sha256(database.read_bytes()).hexdigest()
            result = inventory(home)
            self.assertIsNone(result["legacy_paused"])
            self.assertNotIn("SYNTHETIC-DO-NOT-OUTPUT", json.dumps(result))
            self.assertEqual(hashlib.sha256(database.read_bytes()).hexdigest(), before)

    def test_packaging_is_reproducible_and_excludes_runtime_and_loose_files(self):
        loose = ROOT / "untracked-package-test.md"
        self.assertFalse(loose.exists())
        try:
            loose.write_text("SYNTHETIC-PRIVATE-NOTE", encoding="utf-8")
            with tempfile.TemporaryDirectory() as folder:
                first, second = Path(folder) / "first.zip", Path(folder) / "second.zip"
                self.assertEqual(package(first)["sha256"], package(second)["sha256"])
                with zipfile.ZipFile(first) as archive:
                    names = archive.namelist()
                    self.assertNotIn("config.json", names)
                    self.assertNotIn(loose.name, names)
                    self.assertFalse(any(name.endswith((".dpapi", ".sqlite3", ".log")) for name in names))
                    manifest = json.loads(archive.read("PACKAGE-MANIFEST.json"))
                    self.assertEqual(manifest["version"], VERSION)
                    for name, digest in manifest["files"].items():
                        self.assertEqual(hashlib.sha256(archive.read(name)).hexdigest(), digest)
        finally:
            loose.unlink(missing_ok=True)

    def test_real_smoke_requires_explicit_named_authorization_before_any_account_or_model_call(self):
        with self.assertRaisesRegex(ValueError, "SMOKE_EXPLICIT_AUTHORIZATION_REQUIRED"):
            smoke_codex("must-not-be-executed", "")

    def test_example_never_enables_a_queue_or_duplicates_a_coordinator(self):
        example = json.loads((ROOT / "f02.example.json").read_text())
        self.assertEqual(example["dual_factory"]["role"], "worker")
        self.assertTrue(example["production_paused"])
        self.assertIsNone(example["ports"]["worker_listener"])
        for factory_id, pc in (("F01", "PC1"), ("F02", "PC2")):
            profile = example["factory_mission_profiles"][factory_id]
            self.assertEqual(profile["pc"], pc)
            self.assertFalse(profile["enabled"])
            self.assertEqual(profile["allowed_cards"], {})

    def test_worker_start_is_blocked_before_reading_pairing_material_while_paused(self):
        with tempfile.TemporaryDirectory() as folder:
            config = Path(folder) / "config.json"
            config.write_text((ROOT / "f02.example.json").read_text(), encoding="utf-8")
            run = subprocess.run([sys.executable, str(ROOT / "factory_worker.py"), "--config", str(config), "--run"],
                                 capture_output=True, text=True, timeout=10)
            self.assertEqual(run.returncode, 2)
            self.assertIn("Production is paused", run.stderr)


if __name__ == "__main__":
    unittest.main()
