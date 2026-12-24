"""Path resolution for PathOfBuilding-PoE2, LuaJIT runtime, and MCPBridge.lua."""

from __future__ import annotations

import os
from pathlib import Path

PACKAGE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = PACKAGE_DIR.parent.parent


def _load_dotenv_defaults() -> dict[str, str]:
    env_file = PROJECT_ROOT / ".env"
    values: dict[str, str] = {}
    if env_file.exists():
        for raw in env_file.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            values[k.strip()] = v.strip().strip('"').strip("'")
    return values


def resolve_pob_dir() -> Path:
    dotenv = _load_dotenv_defaults()
    candidates = [
        os.environ.get("POB_DIR"),
        dotenv.get("POB_DIR"),
        str(PROJECT_ROOT / "vendor" / "PathOfBuilding-PoE2"),
        str(PROJECT_ROOT.parent / "PathOfBuilding-PoE2"),
    ]
    for cand in candidates:
        if cand:
            p = Path(cand).expanduser().resolve()
            if (p / "src" / "Launch.lua").exists():
                return p
    raise FileNotFoundError(
        "Could not find PathOfBuilding-PoE2 checkout. Run ./setup.ps1 (Windows) or ./setup.sh (Linux/macOS), or set POB_DIR."
    )


def find_luajit_in_runtime(runtime_dir: Path) -> Path | None:
    names = ("luajit.exe", "luajit") if os.name == "nt" else ("luajit", "luajit.exe")
    for name in names:
        cand = runtime_dir / "bin" / name
        if cand.exists():
            return cand
    return None


def resolve_runtime_dir(pob_dir: Path | None = None) -> Path:
    dotenv = _load_dotenv_defaults()
    pob_dir = pob_dir or resolve_pob_dir()
    candidates = [
        os.environ.get("POB_RUNTIME_DIR"),
        dotenv.get("POB_RUNTIME_DIR"),
        str(PROJECT_ROOT / "vendor" / "runtime-native"),
        str(pob_dir / "runtime-linux"),
    ]
    for cand in candidates:
        if cand:
            p = Path(cand).expanduser().resolve()
            if find_luajit_in_runtime(p) is not None:
                return p
    raise FileNotFoundError(
        "Could not find compiled LuaJIT runtime. Run ./setup.ps1 (Windows) or ./setup.sh (Linux/macOS), or set POB_RUNTIME_DIR."
    )


def resolve_bridge_script() -> Path:
    bridge = PROJECT_ROOT / "lua" / "MCPBridge.lua"
    if bridge.exists():
        return bridge
    raise FileNotFoundError(f"MCPBridge.lua not found at {bridge}")
