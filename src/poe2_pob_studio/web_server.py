"""Local interactive Web UI + REST API for PoE2 PoB Studio (Starlette + Uvicorn)."""

from __future__ import annotations

import argparse
import atexit
import os
from pathlib import Path
from threading import Lock

import uvicorn
from starlette.applications import Starlette
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException
from starlette.requests import Request
from starlette.responses import FileResponse, JSONResponse
from starlette.routing import Mount, Route
from starlette.staticfiles import StaticFiles

from .build_ops import capture_build, compare, resolve
from .config import is_frozen_bundle
from .engine import PoBEngine, encode_pob_code
from .farming import FarmingTracker
from .history import History
from .library import Library
from .mcp_register import (
    get_mcp_status,
    load_runbook_markdown,
    register_client,
    unregister_client,
)
from .poe_auth import (
    clear_tokens,
    fetch_character,
    list_characters,
    oauth_manager,
)

STATIC_DIR = Path(__file__).resolve().parent / "static"


class Studio:
    """One local session. Serialize whole operations, including temporary comparison loads."""

    def __init__(self, engine=None):
        self.hosted = False
        self.icons = {}
        self._engine = engine
        self._farming = None
        self.history = History()
        self.library = Library()
        self.lock = Lock()

    @property
    def engine(self):
        if self._engine is None:
            self._engine = PoBEngine()
            atexit.register(self._engine.close)
        return self._engine

    @property
    def farming(self):
        if self._farming is None:
            self._farming = FarmingTracker()
            atexit.register(self._farming.stop)
        return self._farming

    def load(self, name, **payload):
        method = "load_build_xml" if "xml" in payload else "import_character_json"
        original = self.engine.call("export_build_xml")
        old_history = self.history
        self.history = History()
        try:
            self.engine.call(method, {"name": name, **payload})
            from .upgrades import artwork
            self.icons.update(artwork(payload.get("character_json", {})))
            self.history.baseline(self.engine, name)
            self.library.checkpoint(self.history.snapshots[self.history.cursor])
        except Exception:
            self.history = old_history
            self.engine.call("load_build_xml", {"xml": original["xml"], "name": original.get("build_name")})
            raise


def _err(exc: Exception, status: int = 400) -> JSONResponse:
    return JSONResponse({"error": str(exc)}, status_code=status)


async def index(request: Request) -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


def endpoint(handler):
    async def dispatch(request: Request):
        try:
            body = await request.json() if await request.body() else {}
            if not isinstance(body, dict):
                raise ValueError("Expected a JSON object")
            studio = request.app.state.studio

            def execute():
                with studio.lock:
                    return handler(studio, request, body)

            result = await run_in_threadpool(execute)
            return result if isinstance(result, JSONResponse) else JSONResponse(result)
        except FileNotFoundError as exc:
            return _err(exc, 404)
        except Exception as exc:
            return _err(exc)

    dispatch.__name__ = handler.__name__
    return dispatch


@endpoint
def api_state(studio, request, body):
    engine = studio.engine
    return {
        "stats": engine.call("get_stats"),
        "items": engine.call("get_items", {"include_unequipped": True}),
        "skills": engine.call("get_skills"),
        "config": engine.call("get_config"),
        "icons": studio.icons,
        "hosted": studio.hosted,
        "auth": {} if studio.hosted else oauth_manager.status(),
    }


def engine_action(method):
    @endpoint
    def action(studio, request, body):
        return studio.engine.call(method, body)
    return action


def edit(method, result_key):
    @endpoint
    def action(studio, request, body):
        engine = studio.engine
        history = studio.history
        if not history.snapshots:
            history.baseline(engine, "Initial")
        previous = history.snapshots[:], history.cursor
        result, stats = history.edit(engine, method, body)
        try:
            studio.library.checkpoint(history.snapshots[history.cursor])
        except Exception:
            history.snapshots, history.cursor = previous
            history.snapshots[history.cursor].restore(engine)
            raise
        response = {"stats": stats}
        if result_key:
            response[result_key] = result
        if method == "modify_tree":
            response["graph"] = engine.call("get_tree_graph")
        elif method == "set_character":
            response["skills"] = engine.call("get_skills")
        elif method == "add_item":
            response["items"] = engine.call("get_items", {"include_unequipped": True})
        return response
    return action


@endpoint
def api_history(studio, request, body):
    history = studio.history
    action = request.path_params.get("action")
    if action:
        indexes = {"undo": history.cursor - 1, "redo": history.cursor + 1,
                   "reset": 0, "jump": body.get("index")}
        if action not in indexes:
            raise ValueError("Unknown history action")
        previous = history.cursor
        history.move(studio.engine, indexes[action])
        try:
            studio.library.checkpoint(history.snapshots[history.cursor])
        except Exception:
            history.move(studio.engine, previous)
            raise
    return history.public()


@endpoint
def api_library(studio, request, body):
    library = studio.library
    key = request.path_params.get("key")
    action = request.path_params.get("action")
    if request.method in ("GET", "HEAD"):
        return {"builds": library.list()}
    if request.method == "DELETE":
        library.delete(key)
        return {"ok": True}
    if action == "duplicate":
        return {"build": library.save({}, duplicate=key)}
    if action:
        info, xml = library.get(key)
        if action == "load":
            studio.load(info["name"], xml=xml)
            return {"ok": True}
        if action == "export":
            return {"pob_code": encode_pob_code(xml), "xml": xml}
        raise ValueError("Unknown library action")
    if not isinstance(body.get("save_current", False), bool):
        raise ValueError("save_current must be a boolean")
    save = key is None or body.get("save_current")
    capture = (lambda: capture_build(studio.engine)) if save else None
    return {"build": library.save(body, key, capture=capture)}


@endpoint
def api_build_inspect(studio, request, body):
    _, info = resolve(body)
    return info


@endpoint
def api_build_import(studio, request, body):
    xml, info = resolve(body)
    studio.load(info["name"], xml=xml)
    return {"ok": True}


@endpoint
def api_craft(studio, request, body):
    from .craft import catalogue, pool, plan, COSTS, essences
    if body.pop("dropped", False):
        from .appraisal import appraise
        return appraise(**body)
    if "item_text" in body:
        return plan(**body)
    base = body.get("base", "Ruby Ring")
    return {"bases": sorted(catalogue()[0]), "mods": pool(base, int(body.get("level", 82))),
            "essences": essences(base, int(body.get("level", 82))),
            "prices": {**COSTS, "Alchemy":1, "Annul":1, "Fracture":1,
                       "Essence":1, "Chaos":1, "Desecrate":1, "Corrupt":1}}


@endpoint
def api_compare(studio, request, body):
    if "library_id" in body:
        info, xml = studio.library.get(body["library_id"])
    else:
        xml, info = resolve(body)
    return compare(studio.engine, xml, info["name"])


@endpoint
def api_build_export(studio, request, body):
    result = studio.engine.call("export_build_xml")
    return {**result, "pob_code": encode_pob_code(result["xml"])}


@endpoint
def api_breakdown(studio, request, body):
    stat = request.query_params.get("stat", "").strip()
    if not stat:
        raise ValueError("Missing stat name")
    return studio.engine.call("get_stat_breakdown", {"stat": stat})


@endpoint
def api_options(studio, request, body):
    params = request.query_params
    limit = max(1, min(500, int(params.get("limit", 100))))
    config = studio.engine.call("get_config", {"search": params.get("search", ""), "limit": limit})
    return {"active_inputs": config.get("active_inputs") or {},
            "matching_options": config.get("matching_options") or []}


@endpoint
def api_auth_status(studio, request, body):
    return oauth_manager.status()


@endpoint
def api_auth_start(studio, request, body):
    return oauth_manager.start(open_browser=bool(body.get("open_browser", True)),
                               timeout_seconds=int(body.get("timeout_seconds", 300)))


@endpoint
def api_auth_logout(studio, request, body):
    clear_tokens()
    return oauth_manager.status()


@endpoint
def api_auth_characters(studio, request, body):
    realm = request.query_params.get("realm", "poe2")
    return {"realm": realm, "characters": list_characters(realm=realm)}


@endpoint
def api_auth_import_character(studio, request, body):
    name = body.get("character_name")
    if not name:
        raise ValueError("Missing character_name")
    payload = fetch_character(character_name=name, realm=body.get("realm", "poe2"))
    studio.load(name, character_json=payload)
    return {"ok": True, "character_name": name}


@endpoint
def api_farming_snapshot(studio, request, body):
    stats = items = None
    try:
        stats = studio.engine.call("get_stats")
        items = studio.engine.call("get_items", {"include_unequipped": False})
    except Exception:
        pass
    snap = studio.farming.get_snapshot(stats=stats, items_data=items)
    return JSONResponse(snap, headers={"Access-Control-Allow-Origin": "*"})


@endpoint
def api_farming_refresh(studio, request, body):
    result = studio.farming.trigger_async_refresh(
        include_trade2=bool(body.get("include_trade2", False)), force=bool(body.get("force", True)))
    return JSONResponse(result, headers={"Access-Control-Allow-Origin": "*"})


async def api_optimize(request):
    from .resale import optimize
    try:
        body = await request.json()
        return JSONResponse(await run_in_threadpool(optimize, **body))
    except Exception as exc:
        return _err(exc)


async def api_health(request: Request) -> JSONResponse:
    studio = request.app.state.studio
    return JSONResponse({
        "ok": True,
        "service": "poe2-pob-studio",
        "workspace_version": 1,
        "frozen": is_frozen_bundle(),
        "engine_warm": studio._engine is not None,
    })


@endpoint
def api_mcp_status(studio, request, body):
    return get_mcp_status()


@endpoint
def api_mcp_register(studio, request, body):
    client_id = str(body.get("client") or "").strip()
    if not client_id:
        raise ValueError("Missing client id")
    updated = register_client(client_id)
    return {"ok": True, "updated": updated, "status": get_mcp_status()}


@endpoint
def api_mcp_unregister(studio, request, body):
    client_id = str(body.get("client") or "").strip()
    if not client_id:
        raise ValueError("Missing client id")
    removed = unregister_client(client_id)
    return {"ok": True, "removed": removed, "status": get_mcp_status()}


@endpoint
def api_mcp_runbook(studio, request, body):
    return {"markdown": load_runbook_markdown()}


async def http_error(request, exc):
    return JSONResponse({"error": exc.detail}, status_code=exc.status_code, headers=exc.headers)


@endpoint
def api_workspace(studio, request, body):
    from .workspace import records
    return records(studio, body)


@endpoint
def api_sync(studio, request, body):
    from .workspace import synchronize
    return synchronize(studio, body)


@endpoint
def api_upgrades(studio, request, body):
    from .upgrades import find_upgrades
    result = find_upgrades(studio.engine, **body)
    studio.icons.update(result["icons"])
    return result


def create_app(engine=None):
    application = Starlette(exception_handlers={HTTPException: http_error}, routes=[
        Route("/", index),
        Route("/api/upgrades", api_upgrades, methods=["POST"]),
        Route("/api/workspace", api_workspace, methods=["POST"]),
        Route("/api/sync", api_sync, methods=["POST"]),
        Route("/api/state", api_state),
        Route("/api/tree/graph", engine_action("get_tree_graph")),
        Route("/api/tree/modify", edit("modify_tree", "result"), methods=["POST"]),
        Route("/api/tree/evaluate", engine_action("evaluate_nodes"), methods=["POST"]),
        Route("/api/character", edit("set_character", None), methods=["POST"]),
        Route("/api/build/import", api_build_import, methods=["POST"]),
        Route("/api/build/inspect", api_build_inspect, methods=["POST"]),
        Route("/api/build/export", api_build_export),
        Route("/api/craft/optimize", api_optimize, methods=["POST"]),
        Route("/api/craft", api_craft, methods=["POST"]),
        Route("/api/compare", api_compare, methods=["POST"]),
        Route("/api/library", api_library, methods=["GET", "POST"]),
        Route("/api/library/{key}", api_library, methods=["PUT", "DELETE"]),
        Route("/api/library/{key}/{action}", api_library, methods=["POST"]),
        Route("/api/history", api_history),
        Route("/api/history/{action}", api_history, methods=["POST"]),
        Route("/api/stat/breakdown", api_breakdown),
        Route("/api/config/options", api_options),
        Route("/api/skills/modify", edit("modify_skill_group", "skills"), methods=["POST"]),
        Route("/api/skills/rank-supports", engine_action("rank_supports"), methods=["POST"]),
        Route("/api/items/compare", engine_action("compare_item"), methods=["POST"]),
        Route("/api/items/add", edit("add_item", "result"), methods=["POST"]),
        Route("/api/config", edit("set_config", "config"), methods=["POST"]),
        Route("/api/auth/status", api_auth_status),
        Route("/api/auth/start", api_auth_start, methods=["POST"]),
        Route("/api/auth/logout", api_auth_logout, methods=["POST"]),
        Route("/api/auth/characters", api_auth_characters),
        Route("/api/auth/import-character", api_auth_import_character, methods=["POST"]),
        Route("/api/farming", api_farming_snapshot),
        Route("/api/farming/refresh", api_farming_refresh, methods=["POST"]),
        Route("/api/health", api_health),
        Route("/api/mcp/status", api_mcp_status),
        Route("/api/mcp/register", api_mcp_register, methods=["POST"]),
        Route("/api/mcp/unregister", api_mcp_unregister, methods=["POST"]),
        Route("/api/mcp/runbook", api_mcp_runbook),
        Mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static"),
    ])
    application.state.studio = Studio(engine)
    return application


app = create_app()


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="PoE2 PoB Studio Local Web UI")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=int(os.environ.get("POB_WEB_PORT", "8787")))
    parser.add_argument("--load", help="Optional path to a PoB .xml build file to preload")
    parser.add_argument("--character", help="Optional PoE2 character name to import on startup (requires OAuth)")
    parser.add_argument("--hosted", action="store_true", help="Isolated authenticated accounts from POB_STUDIO_USERS")
    args = parser.parse_args(argv)
    if args.hosted:
        from .hosting import hosted_app
        uvicorn.run(hosted_app(), host=args.host, port=args.port, log_level="warning")
        return

    # Pre-warm engine and optionally load a build
    studio = app.state.studio
    studio.engine.call("get_status")
    if args.load:
        p = Path(args.load).expanduser().resolve()
        if p.exists():
            studio.load(p.stem, xml=p.read_text(encoding="utf-8"))
    elif args.character:
        payload = fetch_character(character_name=args.character, realm="poe2")
        studio.load(args.character, character_json=payload)

    # Start periodic live farming economy poller (15m poe.ninja + 60m Trade2)
    studio.farming.start_background_loop()

    print(f"PoE2 PoB Studio Web UI running at http://{args.host}:{args.port}")
    uvicorn.run(app, host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
