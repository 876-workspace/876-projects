import json
import pathlib
import subprocess
import tempfile
import unittest

SCRIPT = pathlib.Path(__file__).with_name("allow-orchestrator-auto-mode.sh")


class InstallerTest(unittest.TestCase):
    def test_merge_backup_and_idempotence(self):
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "settings.json"
            initial = {"permissions": {"allow": ["existing"]}, "autoMode": {"allow": ["$defaults"], "soft_deny": ["Do not merge 876-workspace/876"]}, "other": True}
            path.write_text(json.dumps(initial))
            def run():
                subprocess.run(["bash", str(SCRIPT), str(path)], check=True, capture_output=True)
            run()
            first = path.read_text()
            result = json.loads(first)
            self.assertEqual(result["autoMode"]["soft_deny"], initial["autoMode"]["soft_deny"])
            self.assertEqual(result["permissions"]["allow"], ["existing", "mcp__876-projects__*", "Bash(gh pr merge:*)", "Bash(eight76 delegate:*)", "Bash(eight76 wait:*)", "Bash(eight76 children:*)", "Bash(codex exec:*)", "Bash(node /tmp/orch/mcp-call.mjs:*)"])
            self.assertEqual(result["autoMode"]["allow"].count("$defaults"), 1)
            self.assertTrue(result["other"])
            self.assertEqual(json.loads(next(path.parent.glob("settings.json.bak.*")).read_text()), initial)
            run()
            self.assertEqual(path.read_text(), first)
            self.assertEqual(len(list(path.parent.glob("settings.json.bak.*"))), 2)

    def test_invalid_json_is_untouched(self):
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "settings.json"
            path.write_text("invalid")
            result = subprocess.run(["bash", str(SCRIPT), str(path)], capture_output=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertEqual(path.read_text(), "invalid")
            self.assertEqual(list(path.parent.glob("*.bak.*")), [])


if __name__ == "__main__":
    unittest.main()
