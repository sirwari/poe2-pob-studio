import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from starlette.testclient import TestClient

from poe2_pob_studio import mcp_register, mcp_server
from poe2_pob_studio.web_server import create_app
from tests.test_web import FakeEngine


class McpAndPortableTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name) / "home"
        self.home.mkdir(parents=True, exist_ok=True)
        self.appdata = self.home / "AppData" / "Roaming"
        self.env_map = {"APPDATA": str(self.appdata)}

        lib_dir = Path(tmp.name) / "library"
        auth_file = Path(tmp.name) / "auth.json"
        p = patch.dict(
            os.environ,
            {
                "POB_STUDIO_LIBRARY_DIR": str(lib_dir),
                "POB_POE_AUTH_FILE": str(auth_file),
            },
        )
        p.start()
        self.addCleanup(p.stop)

    def test_mcp_server_lazy_and_33_tools(self):
        # Importing mcp_server must not instantiate PoBEngine eagerly
        self.assertIsNone(mcp_server._engine_instance)
        tools = mcp_server.mcp._tool_manager.list_tools()
        names = {t.name for t in tools}
        self.assertEqual(len(names), 33, f"Expected 33 tools, got {len(names)}: {sorted(names)}")
        for expected in (
            "pob_plan_craft",
            "pob_get_status",
            "pob_library_list",
            "pob_library_load",
            "pob_library_save",
            "pob_compare_builds",
            "pob_get_farming_strats",
            "pob_evaluate_nodes",
            "pob_rank_supports",
            "pob_compare_item",
        ):
            self.assertIn(expected, names)
        runbook = mcp_server.pob_agent_runbook()
        self.assertIn("Complete 33-Tool MCP Registry", runbook)

    def test_register_and_unregister_all_client_formats(self):
        # Pre-seed existing client directories & configs to verify non-destructive merge + backup
        agy_cfg = self.home / ".gemini" / "config" / "mcp_config.json"
        agy_cfg.parent.mkdir(parents=True, exist_ok=True)
        agy_cfg.write_text(json.dumps({"mcpServers": {"other-tool": {"command": "echo"}}}), encoding="utf-8")

        vscode_dir = self.appdata / "Code" / "User"
        vscode_dir.mkdir(parents=True, exist_ok=True)

        codex_cfg = self.home / ".codex" / "config.toml"
        codex_cfg.parent.mkdir(parents=True, exist_ok=True)
        codex_cfg.write_text('model = "gpt-5"\n', encoding="utf-8")

        updated = mcp_register.register_client(
            "all", home_dir=self.home, platform_name="win32", environ=self.env_map
        )
        updated_ids = {u["id"] for u in updated}
        self.assertEqual(updated_ids, {"antigravity", "vscode", "codex"})

        # Verify backup created and existing server preserved
        self.assertTrue(agy_cfg.with_suffix(".json.bak").exists())
        agy_data = json.loads(agy_cfg.read_text(encoding="utf-8"))
        self.assertIn("other-tool", agy_data["mcpServers"])
        self.assertIn("pob-poe2", agy_data["mcpServers"])

        # Verify VS Code schema uses `servers` + `type: stdio`
        vscode_data = json.loads((vscode_dir / "mcp.json").read_text(encoding="utf-8"))
        self.assertEqual(vscode_data["servers"]["pob-poe2"]["type"], "stdio")

        # Verify Codex TOML section
        codex_txt = codex_cfg.read_text(encoding="utf-8")
        self.assertIn('model = "gpt-5"', codex_txt)
        self.assertIn("[mcp_servers.pob-poe2]", codex_txt)

        status = mcp_register.get_mcp_status(
            home_dir=self.home, platform_name="win32", environ=self.env_map
        )
        by_id = {c["id"]: c for c in status["clients"]}
        self.assertTrue(by_id["antigravity"]["registered"])
        self.assertTrue(by_id["vscode"]["registered"])
        self.assertTrue(by_id["codex"]["registered"])
        self.assertFalse(by_id["cursor"]["registered"])

        # Unregister cleanly preserves unrelated settings
        mcp_register.unregister_client(
            "all", home_dir=self.home, platform_name="win32", environ=self.env_map
        )
        agy_after = json.loads(agy_cfg.read_text(encoding="utf-8"))
        self.assertIn("other-tool", agy_after["mcpServers"])
        self.assertNotIn("pob-poe2", agy_after["mcpServers"])
        self.assertNotIn("[mcp_servers.pob-poe2]", codex_cfg.read_text(encoding="utf-8"))

    def test_web_health_and_mcp_endpoints(self):
        fake = FakeEngine()
        with TestClient(create_app(fake)) as client:
            health = client.get("/api/health").json()
            self.assertTrue(health["ok"])
            self.assertEqual(health["service"], "poe2-pob-studio")

            runbook = client.get("/api/mcp/runbook").json()
            self.assertIn("pob-poe2", runbook["markdown"])

            with patch(
                "poe2_pob_studio.web_server.get_mcp_status",
                side_effect=lambda: mcp_register.get_mcp_status(
                    home_dir=self.home, platform_name="win32", environ=self.env_map
                ),
            ), patch(
                "poe2_pob_studio.web_server.register_client",
                side_effect=lambda cid: mcp_register.register_client(
                    cid, home_dir=self.home, platform_name="win32", environ=self.env_map
                ),
            ), patch(
                "poe2_pob_studio.web_server.unregister_client",
                side_effect=lambda cid: mcp_register.unregister_client(
                    cid, home_dir=self.home, platform_name="win32", environ=self.env_map
                ),
            ):
                st = client.get("/api/mcp/status")
                self.assertEqual(st.status_code, 200)
                self.assertEqual(len(st.json()["clients"]), 7)

                reg = client.post("/api/mcp/register", json={"client": "cursor"})
                self.assertEqual(reg.status_code, 200)
                cursor_state = next(c for c in reg.json()["status"]["clients"] if c["id"] == "cursor")
                self.assertTrue(cursor_state["registered"])

                unreg = client.post("/api/mcp/unregister", json={"client": "cursor"})
                self.assertEqual(unreg.status_code, 200)
                cursor_after = next(c for c in unreg.json()["status"]["clients"] if c["id"] == "cursor")
                self.assertFalse(cursor_after["registered"])


if __name__ == "__main__":
    unittest.main()
