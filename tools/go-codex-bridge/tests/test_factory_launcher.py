"""Exercise the existing launcher with synthetic config and no real services."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


@unittest.skipUnless(os.name == "nt", "Windows launcher")
class FactoryLauncherTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.home = Path(directory.name)
        self.launcher = self.home / "GO-Puente-Codex.ps1"
        source = Path(__file__).resolve().parents[1] / self.launcher.name
        shutil.copyfile(source, self.launcher)
        config = {"dual_factory": {"role": "controller", "team": "PC2",
                                  "coordinator_url": "https://pc1.synthetic.ts.net/remote/"}}
        (self.home / "config.json").write_text(json.dumps(config), encoding="utf-8")

    def run_launcher(self, action):
        path = str(self.launcher).replace("'", "''")
        script = """
            function Start-Process { param($FilePath) Write-Host ('OPENED ' + $FilePath) }
            function Invoke-RestMethod {
                param($Uri, $Method)
                if ($Method -ne 'Get' -or $Uri -ne 'https://pc1.synthetic.ts.net/remote/status') {
                    throw 'Unexpected network request'
                }
                [PSCustomObject]@{version='synthetic'; reservation=@{state='available'};
                                  wheel=@{enabled=$false; reason='OWNER_PAUSED'}}
            }
        """ + "\n& '" + path + "' -Accion '" + action + "'"
        result = subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script],
                                capture_output=True, text=True, errors="replace", timeout=15,
                                creationflags=0x08000000)
        if "PSSecurityException" in result.stderr:
            self.skipTest("ExecutionPolicy blocks scripts. Requires an authorized launcher procedure.")
        return result

    def test_launcher_powershell_syntax(self):
        path = str(self.launcher).replace("'", "''")
        script = ("$factoryTokens=$null\n$factoryErrors=$null\n"
                  "[void][System.Management.Automation.Language.Parser]::ParseFile('" + path + "',"
                  "[ref]$factoryTokens,[ref]$factoryErrors)\n"
                  "if ($factoryErrors.Count) { $factoryErrors | Out-String | Write-Error; exit 1 }")
        result = subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script],
                                capture_output=True, text=True, errors="replace", timeout=15,
                                creationflags=0x08000000)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_controller_reuses_coordinator_panel_without_local_python_or_queue(self):
        result = self.run_launcher("Abrir")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("OPENED https://pc1.synthetic.ts.net/remote/", result.stdout)
        self.assertFalse((self.home / "estado").exists())

    def test_controller_status_only_reads_the_existing_coordinator(self):
        result = self.run_launcher("Estado")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout)["version"], "synthetic")
        self.assertFalse((self.home / "estado").exists())

    def test_controller_cannot_start_local_codex(self):
        result = self.run_launcher("PruebaCodex")
        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn("OPENED", result.stdout)
        self.assertFalse((self.home / "estado").exists())
