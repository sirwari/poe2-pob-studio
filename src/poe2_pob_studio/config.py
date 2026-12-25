"""Path resolution for PathOfBuilding-PoE2, LuaJIT runtime, and MCPBridge.lua."""

from __future__ import annotations

import os
import sys
from pathlib import Path

PACKAGE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = PACKAGE_DIR.parent.parent


def is_frozen_bundle() -> bool:
    return bool(getattr(sys, "frozen", False))


def _bundle_roots() -> list[Path]:
    roots: list[Path] = []
    if is_frozen_bundle():
        exe_dir = Path(sys.executable).resolve().parent
        roots.extend([exe_dir, exe_dir.parent, exe_dir.parent.parent])
        meipass = getattr(sys, "_MEIPASS", None)
        if meipass:
            roots.append(Path(meipass).resolve())
    roots.append(PROJECT_ROOT)
    seen: set[Path] = set()
    unique: list[Path] = []
    for r in roots:
        if r not in seen:
            seen.add(r)
            unique.append(r)
    return unique


def _load_dotenv_defaults() -> dict[str, str]:
    for root in _bundle_roots():
        env_file = root / ".env"
        if env_file.exists():
            values: dict[str, str] = {}
            for raw in env_file.read_text(encoding="utf-8").splitlines():
                line = raw.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                values[k.strip()] = v.strip().strip('"').strip("'")
            return values
    return {}


def resolve_pob_dir() -> Path:
    dotenv = _load_dotenv_defaults()
    candidates: list[str | None] = [
        os.environ.get("POB_DIR"),
        dotenv.get("POB_DIR"),
    ]
    for root in _bundle_roots():
        candidates.append(str(root / "vendor" / "PathOfBuilding-PoE2"))
        candidates.append(str(root / "PathOfBuilding-PoE2"))
    candidates.append(str(PROJECT_ROOT.parent / "PathOfBuilding-PoE2"))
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
    candidates: list[str | None] = [
        os.environ.get("POB_RUNTIME_DIR"),
        dotenv.get("POB_RUNTIME_DIR"),
    ]
    for root in _bundle_roots():
        candidates.append(str(root / "vendor" / "runtime-native"))
        candidates.append(str(root / "runtime-native"))
    candidates.append(str(pob_dir / "runtime-linux"))
    for cand in candidates:
        if cand:
            p = Path(cand).expanduser().resolve()
            if find_luajit_in_runtime(p) is not None:
                return p
    raise FileNotFoundError(
        "Could not find compiled LuaJIT runtime. Run ./setup.ps1 (Windows) or ./setup.sh (Linux/macOS), or set POB_RUNTIME_DIR."
    )


def resolve_bridge_script() -> Path:
    dotenv = _load_dotenv_defaults()
    candidates: list[str | None] = [
        os.environ.get("POB_BRIDGE_SCRIPT"),
        dotenv.get("POB_BRIDGE_SCRIPT"),
    ]
    for root in _bundle_roots():
        candidates.append(str(root / "lua" / "MCPBridge.lua"))
        candidates.append(str(root / "poe2_pob_studio" / "lua" / "MCPBridge.lua"))
    for cand in candidates:
        if cand:
            p = Path(cand).expanduser().resolve()
            if p.exists():
                return p
    raise FileNotFoundError(f"MCPBridge.lua not found (searched {_bundle_roots()})")
