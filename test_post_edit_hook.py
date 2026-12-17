"""Agent Plugins 1.1 post-edit hook contract and syntax-check behavior."""

from __future__ import annotations

import json
import os
import stat
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PLUGIN = ROOT / "plugins" / "holoviewer-post-edit"
HOOK = PLUGIN / "hooks" / "check-edited-files"
SCHEMA = "https://agent-plugins.org/schemas/1.1.0/hooks.schema.json"
PLUGIN_SCHEMA = "https://agent-plugins.org/schemas/1.1.0/plugin.schema.json"


def _run(event: dict, cwd: Path | None = None) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [str(HOOK)],
        cwd=PLUGIN,
        input=json.dumps(event),
        text=True,
        capture_output=True,
        check=False,
    )


def _modify(cwd: Path, operations: list[dict], tool_name: str = "edit_file") -> dict:
    return {
        "hook_event_name": "PostToolUse",
        "session_id": "test-session",
        "cwd": str(cwd),
        "tool_use_id": "tool-1",
        "tool_name": tool_name,
        "tool_input": {},
        "tool_result": "updated",
        "tool_profile": {
            "name": "file.modify",
            "input": {"operations": operations},
            "result": {},
        },
    }


class PostEditHookTests(unittest.TestCase):
    def test_package_matches_agent_plugins_1_1(self):
        hooks = json.loads((PLUGIN / "hooks.json").read_text(encoding="utf-8"))
        manifest = json.loads((PLUGIN / "plugin.json").read_text(encoding="utf-8"))
        self.assertEqual(set(hooks), {"$schema", "hooks"})
        self.assertEqual(hooks["$schema"], SCHEMA)
        self.assertEqual(list(hooks["hooks"]), ["PostToolUse"])
        handler = hooks["hooks"]["PostToolUse"][0]
        self.assertEqual(handler, {"command": "./hooks/check-edited-files"})
        self.assertEqual(manifest["$schema"], PLUGIN_SCHEMA)
        self.assertEqual(manifest["name"], "holoviewer-post-edit")
        mode = HOOK.stat().st_mode
        self.assertTrue(mode & stat.S_IXUSR, "hook command must be executable")
        self.assertTrue(os.access(HOOK, os.X_OK))

        discovery = json.loads((ROOT / ".agents" / "plugins.json").read_text(encoding="utf-8"))
        self.assertEqual(discovery["entries"][0]["path"], "plugins")
        marketplace = json.loads(
            (ROOT / ".agents" / "plugins" / "marketplace.json").read_text(encoding="utf-8")
        )
        self.assertEqual(marketplace["name"], "holoviewer")
        source = marketplace["plugins"][0]["source"]
        self.assertEqual(source["path"], "./plugins/holoviewer-post-edit")
        link = ROOT / ".grok" / "plugins" / "holoviewer-post-edit"
        self.assertTrue(link.is_symlink())
        self.assertEqual(link.resolve(), PLUGIN.resolve())

    def test_clean_repo_files_produce_no_context(self):
        operations = [
            {"kind": "edit", "path": str(ROOT / "app.py")},
            {"kind": "edit", "path": str(ROOT / "public_snapshot.py")},
            {"kind": "write", "path": str(ROOT / "site" / "assets" / "app.js")},
            {"kind": "edit", "path": str(ROOT / "site" / "assets" / "vod-subtitle-core.js")},
            {"kind": "edit", "path": str(ROOT / "cloudflare" / "worker.js")},
            {"kind": "edit", "path": str(ROOT / "scripts" / "check_public_local.sh")},
            {"kind": "edit", "path": str(ROOT / "scripts" / "textbook-lint.mjs")},
            {"kind": "edit", "path": str(PLUGIN / "hooks.json")},
            {"kind": "edit", "path": str(PLUGIN / "plugin.json")},
        ]
        result = _run(_modify(ROOT, operations))
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout, "", result.stdout)
        self.assertEqual(result.stderr, "", result.stderr)

    def test_non_edit_profiles_stay_silent(self):
        shell_event = {
            "hook_event_name": "PostToolUse",
            "session_id": "test-session",
            "cwd": str(ROOT),
            "tool_use_id": "tool-2",
            "tool_name": "run_command",
            "tool_input": {"command": "python3 -m py_compile app.py"},
            "tool_result": "ok",
            "tool_profile": {
                "name": "shell",
                "input": {"command": "python3 -m py_compile app.py"},
                "result": {"output": "ok", "exit_code": 0},
            },
        }
        result = _run(shell_event)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout, "")

        read_event = {
            "hook_event_name": "PostToolUse",
            "session_id": "test-session",
            "cwd": str(ROOT),
            "tool_use_id": "tool-3",
            "tool_name": "read_file",
            "tool_input": {"path": str(ROOT / "app.py")},
            "tool_result": "contents",
            "tool_profile": {
                "name": "file.read",
                "input": {"path": str(ROOT / "app.py")},
                "result": {"content": [{"type": "text", "text": "x"}]},
            },
        }
        result = _run(read_event)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout, "")

    def test_delete_and_paths_outside_the_workspace_are_ignored(self):
        deleted = _run(
            _modify(ROOT, [{"kind": "delete", "path": str(ROOT / "app.py")}])
        )
        self.assertEqual(deleted.returncode, 0)
        self.assertEqual(deleted.stdout, "")

        outside = _run(
            _modify(ROOT, [{"kind": "edit", "path": "/etc/hosts"}])
        )
        self.assertEqual(outside.returncode, 0)
        self.assertEqual(outside.stdout, "")

    def test_syntax_errors_return_additional_context(self):
        with tempfile.TemporaryDirectory(prefix="holoviewer-hook-") as tmp:
            workspace = Path(tmp)
            (workspace / "bad.py").write_text("def (\n", encoding="utf-8")
            (workspace / "bad.js").write_text("const =\n", encoding="utf-8")
            (workspace / "bad.json").write_text("{", encoding="utf-8")
            (workspace / "bad.sh").write_text("if\n", encoding="utf-8")
            (workspace / "ok.py").write_text("print('ok')\n", encoding="utf-8")
            (workspace / "notes.md").write_text("not checked\n", encoding="utf-8")
            event = _modify(
                workspace,
                [
                    {"kind": "edit", "path": str(workspace / "bad.py")},
                    {"kind": "write", "path": str(workspace / "bad.js")},
                    {"kind": "edit", "path": str(workspace / "bad.json")},
                    {"kind": "edit", "path": str(workspace / "bad.sh")},
                    {"kind": "edit", "path": str(workspace / "ok.py")},
                    {"kind": "edit", "path": str(workspace / "notes.md")},
                    {"kind": "move", "from": str(workspace / "ok.py"), "to": str(workspace / "bad.py")},
                ],
            )
            result = _run(event)
        self.assertEqual(result.returncode, 0, result.stderr)
        payload = json.loads(result.stdout)
        self.assertEqual(set(payload), {"additional_context"})
        context = payload["additional_context"]
        self.assertIn("bad.py", context)
        self.assertIn("bad.js", context)
        self.assertIn("bad.json", context)
        self.assertIn("bad.sh", context)
        self.assertNotIn("ok.py", context)
        self.assertNotIn("notes.md", context)

    def test_native_edit_without_profile_is_checked(self):
        with tempfile.TemporaryDirectory(prefix="holoviewer-hook-") as tmp:
            workspace = Path(tmp)
            target = workspace / "native.py"
            target.write_text("def (\n", encoding="utf-8")
            event = {
                "hook_event_name": "PostToolUse",
                "session_id": "test-session",
                "cwd": str(workspace),
                "tool_use_id": "tool-4",
                "tool_name": "StrReplace",
                "tool_input": {"path": str(target), "old_string": "x", "new_string": "y"},
                "tool_result": "updated",
            }
            result = _run(event)
        self.assertEqual(result.returncode, 0, result.stderr)
        payload = json.loads(result.stdout)
        self.assertIn("native.py", payload["additional_context"])

    def test_invalid_stdin_is_silent(self):
        result = subprocess.run(
            [str(HOOK)],
            cwd=PLUGIN,
            input="not-json",
            text=True,
            capture_output=True,
            check=False,
        )
        self.assertEqual(result.returncode, 0)
        self.assertEqual(result.stdout, "")
        self.assertIn("not JSON", result.stderr)


if __name__ == "__main__":
    unittest.main()
