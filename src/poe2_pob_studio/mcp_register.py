"""One-click MCP server registration & diagnostics for AI coding/chat clients.

Supports both standalone packaged desktop builds (`poe2-pob-backend mcp`) and
local source checkouts (`.venv` Python `-m poe2_pob_studio.mcp_server`).
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import sys
import tempfile
from pathlib import Path
from typing import Any

from .config import (
    PACKAGE_DIR,
    PROJECT_ROOT,
    find_luajit_in_runtime,
    is_frozen_bundle,
    resolve_bridge_script,
    resolve_pob_dir,
    resolve_runtime_dir,
)

SERVER_NAME = "pob-poe2"

AGENT_QUICK_PROMPT = """You have access to the `pob-poe2` MCP server — the real headless Path of Building (Path of Exile 2) engine.
Rules when helping with my PoE2 build:
1. Never guess or estimate PoE2 DPS, EHP, Spirit, conversion, passive pathing, or support gem scaling from PoE1 memory. Always query `pob-poe2`.
2. Start by checking `pob_get_status` or `pob_library_list` (or import my build via `pob_load_build` / `pob_import_character`), then inspect `pob_get_stats`, `pob_get_tree`, `pob_get_skills`, `pob_get_items`, and `pob_get_config`.
3. Use non-destructive what-if tools first: `pob_evaluate_nodes` for passive upgrades, `pob_rank_supports` for support gems, `pob_compare_item` for gear swaps, and `pob_compare_builds` for build diffs.
4. After applying changes (`pob_modify_tree`, `pob_modify_skill_group`, `pob_add_item`, `pob_set_config`), re-run `pob_get_stats` to verify resistances, attributes, unreserved Spirit, and warnings, then save via `pob_library_save` or export via `pob_export_build`."""


def _atomic_write_With_backup(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        try:
            existing = path.read_text(encoding="utf-8")
            if existing.strip():
                bak = path.with_suffix(path.suffix + ".bak")
                shutil.copy2(path, bak)
        except OSError:
            pass
    tmp = tempfile.NamedTemporaryFile(
        mode="w", encoding="utf-8", delete=False, dir=str(path.parent)
    )
    try:
        with tmp:
            tmp.write(content)
        os.replace(tmp.name, path)
    finally:
        Path(tmp.name).unlink(missing_ok=True)


def resolve_mcp_command() -> dict[str, Any]:
    """Determine the optimal executable, arguments, and env vars for `pob-poe2`."""
    env_vars: dict[str, str] = {}
    pob_ok = runtime_ok = bridge_ok = False
    pob_dir_str = runtime_dir_str = bridge_str = ""
    luajit_str = ""

    try:
        pob_dir = resolve_pob_dir()
        pob_dir_str = str(pob_dir)
        env_vars["POB_DIR"] = pob_dir_str
        pob_ok = True
    except Exception:
        pob_dir = None

    try:
        runtime_dir = resolve_runtime_dir(pob_dir)
        runtime_dir_str = str(runtime_dir)
        env_vars["POB_RUNTIME_DIR"] = runtime_dir_str
        lj = find_luajit_in_runtime(runtime_dir)
        if lj:
            luajit_str = str(lj)
            runtime_ok = True
    except Exception:
        pass

    try:
        bridge = resolve_bridge_script()
        bridge_str = str(bridge)
        env_vars["POB_BRIDGE_SCRIPT"] = bridge_str
        bridge_ok = True
    except Exception:
        pass

    if is_frozen_bundle():
        cmd = str(Path(sys.executable).resolve())
        args = ["mcp"]
        mode = "standalone"
    else:
        venv_win = PROJECT_ROOT / ".venv" / "Scripts" / "python.exe"
        venv_unix = PROJECT_ROOT / ".venv" / "bin" / "python"
        if os.name == "nt" and venv_win.exists():
            cmd = str(venv_win.resolve())
        elif os.name != "nt" and venv_unix.exists():
            cmd = str(venv_unix.resolve())
        else:
            cmd = str(Path(sys.executable).resolve())
        args = ["-m", "poe2_pob_studio.mcp_server"]
        mode = "venv"

    cmd_exists = Path(cmd).exists()

    return {
        "server_name": SERVER_NAME,
        "mode": mode,
        "command": cmd,
        "args": args,
        "env": env_vars,
        "doctor": {
            "healthy": bool(cmd_exists and pob_ok and runtime_ok and bridge_ok),
            "command_ok": cmd_exists,
            "pob_ok": pob_ok,
            "runtime_ok": runtime_ok,
            "bridge_ok": bridge_ok,
            "pob_dir": pob_dir_str,
            "runtime_dir": runtime_dir_str,
            "luajit_bin": luajit_str,
            "bridge_script": bridge_str,
        },
    }


def _platform_paths(
    home_dir: Path | None = None,
    platform_name: str | None = None,
    environ: dict[str, str] | None = None,
) -> list[dict[str, Any]]:
    env = os.environ if environ is None else environ
    plat = sys.platform if platform_name is None else platform_name
    home = (home_dir or Path.home()).expanduser()

    if plat.startswith("win"):
        appdata = Path(env.get("APPDATA") or (home / "AppData" / "Roaming"))
        claude_desktop_cfg = appdata / "Claude" / "claude_desktop_config.json"
        vscode_cfg = appdata / "Code" / "User" / "mcp.json"
    elif plat == "darwin":
        app_sup = home / "Library" / "Application Support"
        claude_desktop_cfg = app_sup / "Claude" / "claude_desktop_config.json"
        vscode_cfg = app_sup / "Code" / "User" / "mcp.json"
    else:
        xdg = Path(env.get("XDG_CONFIG_HOME") or (home / ".config"))
        claude_desktop_cfg = xdg / "Claude" / "claude_desktop_config.json"
        vscode_cfg = xdg / "Code" / "User" / "mcp.json"

    return [
        {
            "id": "antigravity",
            "name": "Google Antigravity",
            "format": "json_mcpServers",
            "config_path": home / ".gemini" / "config" / "mcp_config.json",
            "detect_paths": [home / ".gemini" / "antigravity", home / ".gemini"],
            "notes": "Reload or check Additional Options (...) > MCP Servers.",
        },
        {
            "id": "claude-desktop",
            "name": "Claude Desktop",
            "format": "json_mcpServers",
            "config_path": claude_desktop_cfg,
            "detect_paths": [claude_desktop_cfg.parent],
            "notes": "Restart Claude Desktop to load tools.",
        },
        {
            "id": "cursor",
            "name": "Cursor",
            "format": "json_mcpServers",
            "config_path": home / ".cursor" / "mcp.json",
            "detect_paths": [home / ".cursor"],
            "notes": "Check Cursor Settings > MCP.",
        },
        {
            "id": "claude-code",
            "name": "Claude Code CLI",
            "format": "json_mcpServers",
            "config_path": home / ".claude.json",
            "detect_paths": [home / ".claude.json", home / ".claude"],
            "notes": "Global user scope in ~/.claude.json.",
        },
        {
            "id": "windsurf",
            "name": "Windsurf",
            "format": "json_mcpServers",
            "config_path": home / ".codeium" / "windsurf" / "mcp_config.json",
            "detect_paths": [home / ".codeium" / "windsurf"],
            "notes": "Refresh MCP servers in Windsurf Cascade.",
        },
        {
            "id": "vscode",
            "name": "VS Code (GitHub Copilot)",
            "format": "json_vscode_servers",
            "config_path": vscode_cfg,
            "detect_paths": [vscode_cfg.parent],
            "notes": "Available in Copilot Chat Agent Mode.",
        },
        {
            "id": "codex",
            "name": "OpenAI Codex CLI",
            "format": "toml_codex",
            "config_path": home / ".codex" / "config.toml",
            "detect_paths": [home / ".codex"],
            "notes": "Adds [mcp_servers.pob-poe2] to ~/.codex/config.toml.",
        },
    ]


def _build_entry(spec: dict[str, Any], fmt: str) -> dict[str, Any]:
    entry: dict[str, Any] = {
        "command": spec["command"],
        "args": list(spec["args"]),
    }
    if spec.get("env"):
        entry["env"] = dict(spec["env"])
    if fmt == "json_vscode_servers":
        return {"type": "stdio", **entry}
    return entry


def _toml_quote(s: str) -> str:
    return json.dumps(s)


def _render_codex_block(spec: dict[str, Any]) -> str:
    lines = [
        f"[mcp_servers.{SERVER_NAME}]",
        f"command = {_toml_quote(spec['command'])}",
        "args = [" + ", ".join(_toml_quote(a) for a in spec["args"]) + "]",
    ]
    env = spec.get("env") or {}
    if env:
        lines.append(f"[mcp_servers.{SERVER_NAME}.env]")
        for k, v in env.items():
            lines.append(f"{k} = {_toml_quote(str(v))}")
    return "\n".join(lines)


_CODEX_SECTION_RE = re.compile(
    rf"(?ms)^\[mcp_servers\.{re.escape(SERVER_NAME)}(?:\.env)?\]\r?\n.*?(?=^\[|\Z)"
)


def _safe_exists(p: Path) -> bool:
    try:
        return p.exists()
    except OSError:
        return False


def _is_registered(client: dict[str, Any]) -> bool:
    cfg = client["config_path"]
    if not _safe_exists(cfg):
        return False
    try:
        txt = cfg.read_text(encoding="utf-8")
        if not txt.strip():
            return False
        fmt = client["format"]
        if fmt == "toml_codex":
            return bool(re.search(rf"(?m)^\[mcp_servers\.{re.escape(SERVER_NAME)}\]", txt))
        data = json.loads(txt)
        if not isinstance(data, dict):
            return False
        root_key = "servers" if fmt == "json_vscode_servers" else "mcpServers"
        servers = data.get(root_key)
        return isinstance(servers, dict) and SERVER_NAME in servers
    except Exception:
        return False


def get_mcp_status(
    *,
    home_dir: Path | None = None,
    platform_name: str | None = None,
    environ: dict[str, str] | None = None,
) -> dict[str, Any]:
    spec = resolve_mcp_command()
    clients_out: list[dict[str, Any]] = []
    for c in _platform_paths(home_dir, platform_name, environ):
        cfg: Path = c["config_path"]
        detected = _safe_exists(cfg) or any(_safe_exists(dp) for dp in c["detect_paths"])
        registered = _is_registered(c)
        fmt = c["format"]
        if fmt == "toml_codex":
            snippet = _render_codex_block(spec)
        elif fmt == "json_vscode_servers":
            snippet = json.dumps({"servers": {SERVER_NAME: _build_entry(spec, fmt)}}, indent=2)
        else:
            snippet = json.dumps({"mcpServers": {SERVER_NAME: _build_entry(spec, fmt)}}, indent=2)
        clients_out.append(
            {
                "id": c["id"],
                "name": c["name"],
                "format": fmt,
                "config_path": str(cfg),
                "detected": detected,
                "registered": registered,
                "notes": c["notes"],
                "snippet": snippet,
            }
        )

    standard_json = json.dumps(
        {"mcpServers": {SERVER_NAME: _build_entry(spec, "json_mcpServers")}},
        indent=2,
    )
    return {
        "server_name": SERVER_NAME,
        "mode": spec["mode"],
        "command": spec["command"],
        "args": spec["args"],
        "env": spec["env"],
        "doctor": spec["doctor"],
        "standard_json": standard_json,
        "agent_prompt": AGENT_QUICK_PROMPT,
        "clients": clients_out,
    }


def register_client(
    client_id: str,
    *,
    home_dir: Path | None = None,
    platform_name: str | None = None,
    environ: dict[str, str] | None = None,
) -> list[dict[str, Any]]:
    spec = resolve_mcp_command()
    defs = _platform_paths(home_dir, platform_name, environ)
    by_id = {c["id"]: c for c in defs}

    if client_id == "all":
        targets = [
            c for c in defs
            if _safe_exists(c["config_path"]) or any(_safe_exists(dp) for dp in c["detect_paths"])
        ]
        if not targets:
            targets = [by_id["antigravity"]]
    else:
        if client_id not in by_id:
            raise ValueError(f"Unknown AI client '{client_id}'. Valid options: {', '.join(by_id)}, all")
        targets = [by_id[client_id]]

    updated: list[dict[str, Any]] = []
    for c in targets:
        cfg: Path = c["config_path"]
        fmt = c["format"]
        if fmt == "toml_codex":
            existing = cfg.read_text(encoding="utf-8") if _safe_exists(cfg) else ""
            cleaned = _CODEX_SECTION_RE.sub("", existing).rstrip()
            block = _render_codex_block(spec)
            new_txt = (cleaned + "\n\n" + block + "\n") if cleaned else (block + "\n")
            _atomic_write_With_backup(cfg, new_txt)
        else:
            root_key = "servers" if fmt == "json_vscode_servers" else "mcpServers"
            data: dict[str, Any] = {}
            if _safe_exists(cfg):
                raw = cfg.read_text(encoding="utf-8").strip()
                if raw:
                    parsed = json.loads(raw)
                    if not isinstance(parsed, dict):
                        raise ValueError(f"Existing config at {cfg} is not a JSON object")
                    data = parsed
            servers = data.get(root_key)
            if not isinstance(servers, dict):
                servers = {}
                data[root_key] = servers
            servers[SERVER_NAME] = _build_entry(spec, fmt)
            _atomic_write_With_backup(cfg, json.dumps(data, indent=2) + "\n")
        updated.append({"id": c["id"], "name": c["name"], "config_path": str(cfg), "registered": True})
    return updated


def unregister_client(
    client_id: str,
    *,
    home_dir: Path | None = None,
    platform_name: str | None = None,
    environ: dict[str, str] | None = None,
) -> list[dict[str, Any]]:
    defs = _platform_paths(home_dir, platform_name, environ)
    by_id = {c["id"]: c for c in defs}
    if client_id == "all":
        targets = defs
    else:
        if client_id not in by_id:
            raise ValueError(f"Unknown AI client '{client_id}'")
        targets = [by_id[client_id]]

    removed: list[dict[str, Any]] = []
    for c in targets:
        cfg: Path = c["config_path"]
        if not _safe_exists(cfg):
            continue
        fmt = c["format"]
        if fmt == "toml_codex":
            existing = cfg.read_text(encoding="utf-8")
            cleaned = _CODEX_SECTION_RE.sub("", existing).rstrip()
            _atomic_write_With_backup(cfg, (cleaned + "\n") if cleaned else "")
        else:
            root_key = "servers" if fmt == "json_vscode_servers" else "mcpServers"
            raw = cfg.read_text(encoding="utf-8").strip()
            if not raw:
                continue
            data = json.loads(raw)
            if isinstance(data, dict) and isinstance(data.get(root_key), dict):
                if SERVER_NAME in data[root_key]:
                    del data[root_key][SERVER_NAME]
                    _atomic_write_With_backup(cfg, json.dumps(data, indent=2) + "\n")
        removed.append({"id": c["id"], "name": c["name"], "config_path": str(cfg), "registered": False})
    return removed


def load_runbook_markdown() -> str:
    candidates = [
        PACKAGE_DIR / "data" / "MCP_AGENT_RUNBOOK.md",
        PROJECT_ROOT / "docs" / "MCP_AGENT_RUNBOOK.md",
    ]
    for p in candidates:
        if _safe_exists(p):
            return p.read_text(encoding="utf-8")
    return "# PoE2 PoB Studio — AI Agent MCP Runbook\n\nRunbook file not found."


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(
        description="Register, inspect, or test the pob-poe2 MCP server across AI clients."
    )
    parser.add_argument(
        "--register",
        nargs="+",
        metavar="CLIENT",
        help="Register pob-poe2 in one or more clients (antigravity, claude-desktop, cursor, claude-code, windsurf, vscode, codex, or all)",
    )
    parser.add_argument(
        "--unregister",
        nargs="+",
        metavar="CLIENT",
        help="Remove pob-poe2 from one or more clients (or all)",
    )
    parser.add_argument("--print-json", action="store_true", help="Print ready-to-paste mcpServers JSON")
    parser.add_argument("--doctor", action="store_true", help="Verify PoB-PoE2 paths, LuaJIT runtime, and live engine boot")
    parser.add_argument("--status", action="store_true", help="Show detected AI clients and registration status")
    args = parser.parse_args(argv)

    if args.register:
        for cid in args.register:
            res = register_client(cid)
            for item in res:
                print(f"[+] Registered {SERVER_NAME} in {item['name']} -> {item['config_path']}")
        return

    if args.unregister:
        for cid in args.unregister:
            res = unregister_client(cid)
            for item in res:
                print(f"[-] Removed {SERVER_NAME} from {item['name']} ({item['config_path']})")
        return

    status = get_mcp_status()
    if args.print_json:
        print(status["standard_json"])
        return

    if args.doctor:
        doc = status["doctor"]
        print(f"Mode           : {status['mode']}")
        print(f"Command        : {status['command']} {' '.join(status['args'])}")
        print(f"PoB Directory  : {doc['pob_dir'] or 'MISSING'} ({'OK' if doc['pob_ok'] else 'FAIL'})")
        print(f"LuaJIT Binary  : {doc['luajit_bin'] or 'MISSING'} ({'OK' if doc['runtime_ok'] else 'FAIL'})")
        print(f"MCPBridge.lua  : {doc['bridge_script'] or 'MISSING'} ({'OK' if doc['bridge_ok'] else 'FAIL'})")
        if doc["healthy"]:
            from .engine import PoBEngine

            eng = PoBEngine()
            try:
                info = eng.call("get_status")
                print(f"Live Engine    : OK (Tree {info.get('tree_version', '1_0')}, PoB {info.get('pob_version', 'PoE2')})")
            finally:
                eng.close()
        else:
            sys.exit(1)
        return

    # Default: print summary status table
    print(f"=== PoE2 PoB Studio MCP ({SERVER_NAME}) ===")
    print(f"Mode    : {status['mode']} ({'Healthy' if status['doctor']['healthy'] else 'Needs Setup'})")
    print(f"Command : {status['command']} {' '.join(status['args'])}")
    print("\nAI Clients:")
    for c in status["clients"]:
        state_lbl = "REGISTERED" if c["registered"] else ("Detected" if c["detected"] else "Not found")
        print(f"  - {c['id']:<15} {c['name']:<26} [{state_lbl}]  ({c['config_path']})")
    print("\nRun with `--register all` or `--register <client-id>` to configure automatically.")


if __name__ == "__main__":
    main()
