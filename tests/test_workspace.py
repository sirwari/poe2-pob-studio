import os
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier
from unittest.mock import patch

from starlette.testclient import TestClient

from poe2_pob_studio.farming import FarmingTracker
from poe2_pob_studio.hosting import Hosted
from poe2_pob_studio.library import Library
from poe2_pob_studio.upgrades import trade_text
from poe2_pob_studio.web_server import create_app
from poe2_pob_studio.workspace import export_versions, import_versions
from test_web import FakeEngine, build


class WorkspaceTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        env = patch.dict(os.environ, POB_STUDIO_LIBRARY_DIR=tmp.name)
        env.start()
        self.addCleanup(env.stop)

    def test_interleaved_saves(self):
        barrier = Barrier(2)
        def capture():
            barrier.wait(timeout=5)
            return build(), {}
        def save(name):
            Library().save({"name":name}, capture=capture)
        with ThreadPoolExecutor(2) as workers:
            list(workers.map(save, ["MCP", "Desktop"]))
        self.assertEqual({row["name"] for row in Library().list()}, {"MCP", "Desktop"})

    def test_legacy_migration(self):
        import json
        from uuid import uuid4
        key = str(uuid4())
        record = {"name":"Legacy","id":key,"notes":"","updated_at":"2026"}
        (self.root / "index.json").write_text(json.dumps({key: record}))
        (self.root / (key+".xml")).write_text(build())
        self.assertEqual(Library().get(key), (record,build()))
        Library().save({"name":"Renamed"},key)
        self.assertEqual(Library().get(key)[0]["name"],"Renamed")

    def test_checkpoint_error_rolls_back(self):
        engine = FakeEngine()
        with TestClient(create_app(engine)) as client:
            with patch.object(Library, "checkpoint", side_effect=OSError("disk full")):
                self.assertEqual(client.post("/api/config", json={"inputs":{"x":1}}).status_code,400)
                self.assertEqual(engine.level,50)
                self.assertEqual(client.get("/api/history").json()["cursor"],0)

    def test_recover_after_restart(self):
        with TestClient(create_app(FakeEngine())) as client:
            client.post("/api/config", json={"inputs":{"x":1}})
        second = FakeEngine()
        with TestClient(create_app(second)) as client:
            data = client.post("/api/workspace", json={}).json()
            point = data["recovery"][0]
            res = client.post("/api/workspace", json={"action":"restore","id":point["id"]})
            self.assertEqual(res.status_code, 200, res.text)
            self.assertEqual(second.level, 51)

    def test_hosted_accounts_and_sync(self):
        users = {"one":"a"*24,"two":"b"*24}
        server = Hosted(users, self.root/"host", lambda:create_app(FakeEngine()))
        library = Library()
        library.save({"name":"A"}, capture=lambda:(build(),{}))
        with TestClient(server) as client:
            self.assertEqual(client.get("/api/state").status_code,401)
            client.auth = ("one",users["one"])
            for i in [1,0]:
                data = client.post("/api/sync",json={"versions":export_versions(library)}).json()
                self.assertEqual(data["added"], i)
            self.assertEqual(client.post("/api/mcp/register",json={}).status_code,403)
            client.post("/api/config",json={"inputs":{"x":1}})
            client.post("/api/workspace",json=dict(action="run",strategy="Test",maps=2,minutes=10,cost=1,loot=2))
            client.post("/api/workspace",json=dict(action="guide",name="A",notes="step 1"))
            data = client.post("/api/workspace",json={}).json()
            for key in ["guides","runs","builds","recovery"]:
                self.assertEqual(len(data[key]),1)
            client.auth = ("two",users["two"])
            data = client.post("/api/workspace",json={}).json()
            for key in ["guides","runs","builds","recovery"]:
                self.assertEqual(data[key],[])
            self.assertEqual(client.get("/api/state").json()["stats"]["summary"]["level"],50)

    def test_divergent_versions_survive_sync(self):
        first = Library()
        first.save({"name":"One"},capture=lambda:(build(50),{}))
        with patch.dict(os.environ, POB_STUDIO_LIBRARY_DIR=str(self.root/"remote")):
            second = Library()
            second.save({"name":"One"},capture=lambda:(build(51),{}))
        self.assertEqual(import_versions(second,export_versions(first)),1)
        self.assertEqual(import_versions(first,export_versions(second)),1)
        self.assertEqual(import_versions(first,export_versions(second)),0)
        self.assertEqual({row["xml"] for row in export_versions(first).values()}, {build(50),build(51)})

    def test_missing_prices(self):
        tracker = FarmingTracker()
        tracker._cache = {}
        snapshot = tracker.get_snapshot()
        self.assertTrue(snapshot["strategies"])
        for row in snapshot["strategies"]:
            if row["missing_prices"]:
                self.assertIsNone(row["div_per_hour"])
                self.assertIsNone(row["net_profit_div"])
        self.assertTrue(any(row["missing_prices"] for row in snapshot["strategies"]))

    def test_trade_mods(self):
        raw = trade_text(dict(baseType="Ruby Ring",name="Rare",ilvl=80,
            implicitMods=[{"description":"+25% to [Resistances|Fire Resistance]"}],
            explicitMods=["+50 to maximum Life"]))
        self.assertIn("+25% to Fire Resistance",raw)
        self.assertIn("+50 to maximum Life",raw)

