import json
import os
import tempfile
import unittest
import xml.etree.ElementTree as ET
from html import escape
from pathlib import Path
from unittest.mock import patch
from uuid import UUID

from starlette.testclient import TestClient

from poe2_pob_studio.engine import decode_pob_code, encode_pob_code
from poe2_pob_studio.web_server import app, create_app


def build(level=50):
    return (f'<PathOfBuilding2><Build name="Test" className="Witch" ascendClassName="Infernalist" '
            f'level="{level}" mainSocketGroup="1"/><Skills activeSkillSet="1">'
            '<SkillSet id="1"><Skill><Gem nameSpec="Spark"/></Skill></SkillSet></Skills></PathOfBuilding2>')


class FakeEngine:
    def __init__(self):
        self.level = 50
        self.name = "Original"
        self.calls = []

    def call(self, method, params=None):
        self.calls.append((method, params))
        n = self.level
        if method == "export_build_xml":
            return {"build_name": self.name, "xml": build(n)}
        if method == "load_build_xml":
            self.name = params["name"]
            self.level = int(ET.fromstring(params["xml"]).find("Build").get("level"))
            if self.level == 99:
                raise RuntimeError("Invalid build")
            return {}
        if method == "get_stats":
            return {
                "summary": {"build_name": self.name, "level": n, "class_name": "Witch",
                            "ascendancy_name": "Infernalist", "main_skill": "Spark",
                            "passive_points_used": n - 1},
                "resources": {"life": n * 10, "energy_shield": n},
                "offence": {"combined_dps": n * 2, "full_dps": n * 3},
                "defence": {"total_ehp": n * 9, "armour": n + 4, "evasion": n + 5},
                "resistances": {"fire": n, "cold": n, "lightning": n, "chaos": n},
                "attributes": {"str": 30, "int": 30, "dex": 30},
            }
        if method == "get_tree_graph":
            if n == 13:
                raise RuntimeError("Graph failed")
            return {"nodes": [{"id": i, "dn": f"Node {i}", "alloc": i == n, "t": "N",
                               "x": i * 120, "y": i * 90, "sd": ["Life"]}
                              for i in range(45, 56)], "edges": []}
        if method == "get_items":
            return {"equipped": [{"slot": "Boots", "name": f"Boots {n}", "mods": []}], "unequipped": []}
        if method == "get_skills":
            return {"socket_groups": [{"label": "Storm", "index": 1, "is_main": True,
                                       "gems": [{"name": "Spark", "level": n}]}]}
        if method == "get_config":
            return {"active_inputs": {"rage": n}, "matching_options": [{"var": "rage", "current_value": n}]}
        if method == "get_stat_breakdown":
            return {"stat": params["stat"], "value": n, "breakdown": ["Base"], "modifiers": []}
        if method in ("modify_tree", "set_character", "modify_skill_group", "add_item",
                      "set_config", "import_character_json"):
            self.level = params.get("level", n + 1)
            if params.get("fail"):
                raise RuntimeError("Edit failed")
            return {}
        if method == "evaluate_nodes" and params.get("nodes"):
            return {"results": [{"id": params["nodes"][0], "delta": 5, "life_delta": 3}]}
        if method in ("compare_item", "rank_supports", "evaluate_nodes"):
            return {"results": []}
        raise AssertionError(method)


class WebTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        env = patch.dict(os.environ, POB_STUDIO_LIBRARY_DIR=tmp.name)
        env.start()
        self.addCleanup(env.stop)
        self.engine = FakeEngine()
        self.client = TestClient(create_app(self.engine))
        self.addCleanup(self.client.close)

    def post(self, path, **body):
        response = self.client.post("/api/" + path, json=body)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def history(self):
        return self.client.get("/api/history").json()

    def test_lazy_and_existing_routes(self):
        self.assertIsNone(app.state.studio._engine)
        with TestClient(app) as client:
            self.assertEqual(client.get("/").status_code, 200)
            self.assertEqual(client.get("/static/app.js").status_code, 200)
            self.assertEqual(client.post("/api/build/inspect", json={"input": build()}).status_code, 200)
        self.assertIsNone(app.state.studio._engine)
        for key in ("state", "tree/graph", "build/export", "auth/status", "farming"):
            self.assertEqual(self.client.get("/api/" + key).status_code, 200)
        for key in ("tree/evaluate", "skills/rank-supports", "items/compare"):
            self.post(key)
        self.assertEqual(self.history()["entries"], [])

    def test_library(self):
        for name in (" ", "x" * 101, None):
            self.assertEqual(self.client.post("/api/library", json={"name": name}).status_code, 400)
        item = self.post("library", name="  ../Witch  ", notes="Draft")["build"]
        self.assertEqual(item["name"], "../Witch")
        self.assertEqual(item["passive_points_used"], 49)
        key = str(UUID(item["id"]))
        path = "library/" + key
        xml = self.root / (key + ".xml")
        self.assertEqual(xml.read_text(), build())
        other = self.post(path + "/duplicate")["build"]
        self.assertNotEqual(other["id"], key)
        self.assertEqual(other["name"], "../Witch (copy)")
        self.assertEqual(other["notes"], "Draft")
        self.post("config", inputs={"x": 1})
        self.client.put("/api/" + path, json={"name": "New", "notes": "Done"})
        self.assertEqual(xml.read_text(), build())
        saved = self.client.put("/api/" + path, json={"save_current": True}).json()["build"]
        self.assertEqual(saved["level"], 51)
        self.assertEqual(saved["notes"], "Done")
        listing = self.client.get("/api/library").json()["builds"]
        self.assertEqual(listing, [saved, other])
        self.assertNotIn("xml", saved)
        self.assertEqual(decode_pob_code(self.post(path + "/export")["pob_code"]), build(51))
        self.post("library/" + other["id"] + "/load")
        self.assertEqual(self.engine.level, 50)
        self.assertEqual(self.history()["entries"][0]["label"], other["name"])
        self.assertEqual(self.client.delete("/api/" + path).json(), {"ok": True})
        self.assertFalse(xml.exists())
        self.assertEqual(self.client.post("/api/" + path + "/load").status_code, 404)
        self.assertEqual(self.client.delete("/api/library/bad").status_code, 400)

    def test_atomic_index_failure(self):
        item = self.post("library", name="First")["build"]
        self.engine.level = 70
        replace = os.replace

        def fail_index(src, dst):
            if Path(dst).name == "index.json":
                raise OSError("disk full")
            replace(src, dst)

        with patch("poe2_pob_studio.library.os.replace", side_effect=fail_index):
            response = self.client.put("/api/library/" + item["id"], json={"save_current": True})
            self.assertIn("disk full", response.json()["error"])
        self.assertEqual({p.name for p in self.root.iterdir()}, {"index.json", item["id"] + ".xml", "studio.sqlite"})
        self.assertEqual((self.root / (item["id"] + ".xml")).read_text(), build())
        self.assertEqual(json.loads((self.root / "index.json").read_text())[item["id"]], item)

    def test_timeline(self):
        self.post("tree/modify", allocate=[2, 3])
        self.post("character", main_socket_group=1)
        self.post("skills/modify", action="update")
        self.post("items/add", equip=True)
        self.post("config", label="Custom", inputs={"rage": 1})
        entries = self.history()["entries"]
        self.assertEqual([x["label"] for x in entries], ["Initial", "Allocate 2 nodes", "Set main skill",
                                                        "Update skill group", "Equip item", "Custom"])
        self.assertNotIn("xml", entries[0])
        self.assertEqual(entries[1]["deltas"]["dps"], 2)
        self.assertEqual(entries[1]["deltas"]["life"], 10)
        self.assertEqual(entries[1]["deltas"]["fire_res"], 1)
        for action, idx in [("undo", 4), ("redo", 5), ("jump", 2), ("reset", 0)]:
            self.assertEqual(self.post("history/" + action, index=idx)["cursor"], idx)
            self.assertEqual(self.engine.level, 50 + idx)
        self.post("tree/modify", deallocate=[2])
        self.assertEqual(len(self.history()["entries"]), 2)
        self.assertEqual(self.client.post("/api/history/redo").status_code, 400)
        self.assertEqual(self.client.post("/api/config", json={"fail": True}).status_code, 400)
        self.assertEqual(self.engine.level, 51)
        self.assertEqual(len(self.history()["entries"]), 2)

    def test_limit_and_import_baselines(self):
        for _ in range(102):
            self.post("config")
        self.assertEqual(len(self.history()["entries"]), 100)
        self.assertEqual(self.post("history/reset")["entries"][0]["stats"]["life"], 530)
        self.post("build/import", pob_code=encode_pob_code(build()), name="Imported")
        self.assertEqual(self.history()["entries"][0]["label"], "Imported")
        with patch("poe2_pob_studio.web_server.fetch_character", return_value={}):
            self.post("auth/import-character", character_name="Alice")
        self.assertEqual(len(self.history()["entries"]), 1)
        self.assertEqual(self.history()["entries"][0]["label"], "Alice")

    def test_compare_restores_on_success_and_failure(self):
        key = self.post("library", name="Saved")["build"]["id"]
        self.post("tree/modify", allocate=[51])
        history = self.history()
        for source in ({"library_id": key}, {"xml": build()}, {"pob_code": encode_pob_code(build())}):
            diff = self.post("compare", **source)
            self.assertTrue(diff["restored"])
            self.assertEqual(diff["deltas"]["life"], 10)
            self.assertEqual(diff["tree"]["added"], [{"id": 51, "name": "Node 51"}])
            self.assertEqual(diff["tree"]["removed"][0]["id"], 50)
            self.assertEqual(diff["items"][0]["target"]["name"], "Boots 50")
            self.assertEqual(diff["skills"][0]["label"], "Storm")
            self.assertEqual(self.engine.name, "Original")
        failed = self.client.post("/api/compare", json={"xml": build(13)})
        self.assertEqual(failed.json()["error"], "Graph failed")
        self.assertEqual(self.engine.level, 51)
        self.assertEqual(self.history(), history)

    def test_failed_load_keeps_current_build_and_history(self):
        self.post("config", inputs={"rage": 5})
        history = self.history()
        for path in ("compare", "build/import"):
            response = self.client.post("/api/" + path, json={"input": build(99)})
            self.assertEqual(response.json(), {"error": "Invalid build"})
            self.assertEqual((self.engine.name, self.engine.level), ("Original", 51))
            self.assertEqual(self.history(), history)
        with patch.object(self.engine, "call", wraps=self.engine.call) as call:
            def fail_first(method, params=None):
                if call.call_count == 1:
                    self.engine.level = -1
                    raise RuntimeError("Failed restore")
                return FakeEngine.call(self.engine, method, params)
            call.side_effect = fail_first
            self.assertEqual(self.client.post("/api/history/undo").status_code, 400)
        self.assertEqual(self.engine.level, 51)
        self.assertEqual(self.history(), history)

    def test_validation(self):
        self.assertEqual(self.client.post("/api/library", content=b"{").status_code, 400)
        self.assertEqual(self.client.get("/api/history/missing").status_code, 405)
        self.assertIn("error", self.client.get("/api/no-route").json())
        self.post("config")
        for value in (True, 0.5, "0", -1, 100):
            self.assertEqual(self.client.post("/api/history/jump", json={"index": value}).status_code, 400)
        self.assertEqual(self.history()["cursor"], 1)
        item = self.post("library", name="x" * 100)["build"]
        path = "library/" + item["id"]
        copy = self.post(path + "/duplicate")["build"]
        self.assertEqual(len(copy["name"]), 100)
        self.assertTrue(copy["name"].endswith(" (copy)"))
        for bad in ({"notes": 1}, {"name": "  "}, {"save_current": "false"}):
            self.assertEqual(self.client.put("/api/" + path, json=bad).status_code, 400)

    def test_detect(self):
        for fmt, value in (("xml", build()), ("pob_code", encode_pob_code(build()))):
            preview = self.post("build/inspect", input=value)
            self.assertEqual(preview["format"], fmt)
            self.assertEqual(preview["main_skill"], "Spark")
            self.assertEqual(preview["level"], 50)
            self.assertFalse(self.engine.calls)
        for bad in ("not a code", "<foo/>", "<!DOCTYPE x>" + build(), "https://evil.example/pobb.in/id"):
            self.assertEqual(self.client.post("/api/build/inspect", json={"input": bad}).status_code, 400)
        self.post("build/import", input=build(54))
        self.assertEqual(self.engine.level, 54)

    @patch("poe2_pob_studio.poe_auth._http_request")
    def test_urls(self, fetch):
        code = encode_pob_code(build(52))
        for path, raw, response in [
            ("pobb.in/id?x=y", "pobb.in/pob/id", code),
            ("poe.ninja/poe2/pob/id", "poe.ninja/poe2/pob/raw/id", code),
            ("pastebin.com/id", "pastebin.com/raw/id", build(52)),
            ("maxroll.gg/poe2/pob/id", "maxroll.gg/poe2/pob/id", f'<script>"{code}"</script>'),
            ("poedb.tw/pob/id", "poedb.tw/pob/id", "<pre>" + build(52) + "</pre>"),
            ("poe2db.tw/pob/id", "poe2db.tw/pob/id", "<pre>" + escape(build(52)) + "</pre>"),
        ]:
            fetch.return_value = (200, response)
            url = "https://" + path
            self.assertEqual(self.post("build/inspect", input=url)["format"], "url")
            self.assertEqual(fetch.call_args.args[0], "https://" + raw)
            self.assertEqual(self.post("compare", url=url)["target"]["level"], 52)
            self.post("build/import", url=url)
            self.assertEqual(self.engine.level, 52)
        fetch.return_value = (200, "<html>Empty</html>")
        self.assertIn("No embedded", self.client.post("/api/build/import", json={"url": url}).json()["error"])

    def test_options_and_breakdown(self):
        data = self.client.get("/api/config/options?search=rage&limit=2").json()
        self.assertEqual(data["matching_options"][0]["var"], "rage")
        self.assertEqual(self.engine.calls[-1], ("get_config", {"search": "rage", "limit": 2}))
        self.assertEqual(self.client.get("/api/stat/breakdown?stat=Life").json()["value"], 50)
        self.assertEqual(self.client.get("/api/stat/breakdown").status_code, 400)
