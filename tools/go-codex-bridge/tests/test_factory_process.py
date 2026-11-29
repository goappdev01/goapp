"""Real harmless Windows child trees, not Codex or production processes."""
import os
import subprocess
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from factory_process import TreeProcess


@unittest.skipUnless(os.name == "nt", "Windows Job Objects")
class ProcessTests(unittest.TestCase):
    def start(self, code):
        return TreeProcess([sys.executable, "-c", code], stdin=subprocess.DEVNULL,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    def test_owned_process_finishes_with_a_verified_empty_tree(self):
        child = self.start("print('F02 PROCESS FIXTURE')")
        try:
            self.assertEqual(child.wait(timeout=10), 0)
            self.assertTrue(child.tree_empty)
        finally:
            child.stop()

    def test_parent_exit_does_not_leave_its_owned_descendant_running(self):
        child = self.start("import subprocess,sys;subprocess.Popen([sys.executable,'-c','import time;time.sleep(60)'])")
        try:
            self.assertEqual(child.wait(timeout=10), 0)
            self.assertTrue(child.tree_empty)
        finally:
            child.stop()

    def test_stop_terminates_only_the_owned_tree_and_reports_proof(self):
        child = self.start("import time;time.sleep(60)")
        child.stop()
        self.assertTrue(child.tree_empty)
        self.assertIsNotNone(child.poll())


if __name__ == "__main__":
    unittest.main()
