"""Local interactive Web UI + REST API for PoE2 PoB Studio (Starlette + Uvicorn)."""

from __future__ import annotations

import argparse
import atexit
import os
from pathlib import Path
from typing import Any

import uvicorn
from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import FileResponse, JSONResponse
from starlette.routing import Mount, Route
from starlette.staticfiles import StaticFiles

from .engine import PoBEngine, PoBEngineError, decode_pob_code, encode_pob_code
from .farming import FarmingTracker
from .poe_auth import (
    PoEAuthError,
    clear_tokens,
    fetch_build_site_code,
    fetch_character,
    list_characters,
    oauth_manager,
)

STATIC_DIR = Path(__file__).resolve().parent / "static"

_engine = PoBEngine()
atexit.register(_engine.close)

_farming = FarmingTracker()
atexit.register(_farming.stop)


def _err(exc: Exception, status: int = 400) -> JSONResponse:
    return JSONResponse({"error": str(exc)}, status_code=status)


async def _json_body(request: Request) -> dict[str, Any]:
    try:
        data = await request.json()
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


async def index(request: Request) -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


async def api_state(request: Request) -> JSONResponse:
    """Return full build snapshot (stats, items, skills, config, auth status)."""
    try:
        return JSONResponse(
            {
                "stats": _engine.call("get_stats"),
                "items": _engine.call("get_items", {"include_unequipped": True}),
                "skills": _engine.call("get_skills"),
                "config": _engine.call("get_config"),
                "auth": oauth_manager.status(),
            }
        )
    except Exception as exc:
        return _err(exc, 500)


async def api_tree_graph(request: Request) -> JSONResponse:
    try:
        return JSONResponse(_engine.call("get_tree_graph"))
    except Exception as exc:
        return _err(exc, 500)


async def api_tree_modify(request: Request) -> JSONResponse:
    try:
        body = await _json_body(request)
        res = _engine.call("modify_tree", body)
        return JSONResponse(
            {
                "result": res,
                "stats": _engine.call("get_stats"),
                "graph": _engine.call("get_tree_graph"),
            }
        )
    except Exception as exc:
        return _err(exc)


async def api_tree_evaluate(request: Request) -> JSONResponse:
    try:
        body = await _json_body(request)
        res = _engine.call("evaluate_nodes", body)
        return JSONResponse(res)
    except Exception as exc:
        return _err(exc)


async def api_character(request: Request) -> JSONResponse:
    try:
        body = await _json_body(request)
        _engine.call("set_character", body)
        return JSONResponse(
            {
                "stats": _engine.call("get_stats"),
                "skills": _engine.call("get_skills"),
            }
        )
    except Exception as exc:
        return _err(exc)


async def api_build_import(request: Request) -> JSONResponse:
    try:
        body = await _json_body(request)
        pob_code = body.get("pob_code")
        url = body.get("url")
        xml = body.get("xml")
        name = body.get("name") or "Imported Build"
        if url:
            pob_code = fetch_build_site_code(url)
        if pob_code:
            xml = decode_pob_code(pob_code)
        if not xml:
            raise ValueError("Provide pob_code, url, or xml")
        _engine.call("load_build_xml", {"xml": xml, "name": name})
        return JSONResponse({"ok": True})
    except Exception as exc:
        return _err(exc)


async def api_build_export(request: Request) -> JSONResponse:
    try:
        res = _engine.call("export_build_xml")
        xml = res["xml"]
        return JSONResponse(
            {
                "build_name": res.get("build_name"),
                "pob_code": encode_pob_code(xml),
                "xml": xml,
            }
        )
    except Exception as exc:
        return _err(exc, 500)


async def api_skills_modify(request: Request) -> JSONResponse:
    try:
        body = await _json_body(request)
        skills = _engine.call("modify_skill_group", body)
        return JSONResponse({"skills": skills, "stats": _engine.call("get_stats")})
    except Exception as exc:
        return _err(exc)


async def api_skills_rank_supports(request: Request) -> JSONResponse:
    try:
        body = await _json_body(request)
        return JSONResponse(_engine.call("rank_supports", body))
    except Exception as exc:
        return _err(exc)


async def api_item_compare(request: Request) -> JSONResponse:
    try:
        body = await _json_body(request)
        return JSONResponse(_engine.call("compare_item", body))
    except Exception as exc:
        return _err(exc)


async def api_item_add(request: Request) -> JSONResponse:
    try:
        body = await _json_body(request)
        res = _engine.call("add_item", body)
        return JSONResponse(
            {
                "result": res,
                "items": _engine.call("get_items", {"include_unequipped": True}),
                "stats": _engine.call("get_stats"),
            }
        )
    except Exception as exc:
        return _err(exc)


async def api_config_set(request: Request) -> JSONResponse:
    try:
        body = await _json_body(request)
        cfg = _engine.call("set_config", body)
        return JSONResponse({"config": cfg, "stats": _engine.call("get_stats")})
    except Exception as exc:
        return _err(exc)


async def api_auth_status(request: Request) -> JSONResponse:
    return JSONResponse(oauth_manager.status())


async def api_auth_start(request: Request) -> JSONResponse:
    try:
        body = await _json_body(request)
        res = oauth_manager.start(
            open_browser=bool(body.get("open_browser", True)),
            timeout_seconds=int(body.get("timeout_seconds", 300)),
        )
        return JSONResponse(res)
    except Exception as exc:
        return _err(exc)


async def api_auth_logout(request: Request) -> JSONResponse:
    clear_tokens()
    return JSONResponse(oauth_manager.status())


async def api_auth_characters(request: Request) -> JSONResponse:
    try:
        realm = request.query_params.get("realm", "poe2")
        chars = list_characters(realm=realm)
        return JSONResponse({"realm": realm, "characters": chars})
    except (PoEAuthError, PoBEngineError) as exc:
        return _err(exc)


async def api_auth_import_character(request: Request) -> JSONResponse:
    try:
        body = await _json_body(request)
        char_name = body.get("character_name")
        realm = body.get("realm", "poe2")
        if not char_name:
            raise ValueError("Missing character_name")
        payload = fetch_character(character_name=char_name, realm=realm)
        _engine.call("import_character_json", {"character_json": payload, "name": char_name})
        return JSONResponse({"ok": True, "character_name": char_name})
    except Exception as exc:
        return _err(exc)


async def api_farming_snapshot(request: Request) -> JSONResponse:
    try:
        stats = None
        items = None
        try:
            stats = _engine.call("get_stats")
            items = _engine.call("get_items", {"include_unequipped": False})
        except Exception:
            pass
        snap = _farming.get_snapshot(stats=stats, items_data=items)
        return JSONResponse(snap, headers={"Access-Control-Allow-Origin": "*"})
    except Exception as exc:
        return _err(exc, 500)


async def api_farming_refresh(request: Request) -> JSONResponse:
    try:
        body = await _json_body(request)
        include_trade2 = bool(body.get("include_trade2", False))
        force = bool(body.get("force", True))
        res = _farming.trigger_async_refresh(include_trade2=include_trade2, force=force)
        return JSONResponse(res, headers={"Access-Control-Allow-Origin": "*"})
    except Exception as exc:
        return _err(exc, 500)


app = Starlette(
    routes=[
        Route("/", index),
        Route("/api/state", api_state),
        Route("/api/tree/graph", api_tree_graph),
        Route("/api/tree/modify", api_tree_modify, methods=["POST"]),
        Route("/api/tree/evaluate", api_tree_evaluate, methods=["POST"]),
        Route("/api/character", api_character, methods=["POST"]),
        Route("/api/build/import", api_build_import, methods=["POST"]),
        Route("/api/build/export", api_build_export),
        Route("/api/skills/modify", api_skills_modify, methods=["POST"]),
        Route("/api/skills/rank-supports", api_skills_rank_supports, methods=["POST"]),
        Route("/api/items/compare", api_item_compare, methods=["POST"]),
        Route("/api/items/add", api_item_add, methods=["POST"]),
        Route("/api/config", api_config_set, methods=["POST"]),
        Route("/api/auth/status", api_auth_status),
        Route("/api/auth/start", api_auth_start, methods=["POST"]),
        Route("/api/auth/logout", api_auth_logout, methods=["POST"]),
        Route("/api/auth/characters", api_auth_characters),
        Route("/api/auth/import-character", api_auth_import_character, methods=["POST"]),
        Route("/api/farming", api_farming_snapshot),
        Route("/api/farming/refresh", api_farming_refresh, methods=["POST"]),
        Mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static"),
    ]
)


def main() -> None:
    parser = argparse.ArgumentParser(description="PoE2 PoB Studio Local Web UI")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=int(os.environ.get("POB_WEB_PORT", "8787")))
    parser.add_argument("--load", help="Optional path to a PoB .xml build file to preload")
    parser.add_argument("--character", help="Optional PoE2 character name to import on startup (requires OAuth)")
    args = parser.parse_args()

    # Pre-warm engine and optionally load a build
    _engine.call("get_status")
    if args.load:
        p = Path(args.load).expanduser().resolve()
        if p.exists():
            _engine.call("load_build_xml", {"xml": p.read_text(encoding="utf-8"), "name": p.stem})
    elif args.character:
        payload = fetch_character(character_name=args.character, realm="poe2")
        _engine.call("import_character_json", {"character_json": payload, "name": args.character})

    # Start periodic live farming economy poller (15m poe.ninja + 60m Trade2)
    _farming.start_background_loop()

    print(f"PoE2 PoB Studio Web UI running at http://{args.host}:{args.port}")
    uvicorn.run(app, host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
