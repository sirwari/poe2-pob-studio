#!/usr/bin/env python3
"""Sync src/poe2_pob_studio/data/farming_strats.json into scalpel-plugin/poe2-farm-value/plugin.js."""
from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATALOG_PATH = ROOT / "src" / "poe2_pob_studio" / "data" / "farming_strats.json"
PLUGIN_PATH = ROOT / "scalpel-plugin" / "poe2-farm-value" / "plugin.js"


def main() -> None:
    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    plugin_src = PLUGIN_PATH.read_text(encoding="utf-8")
    replacement = (
        "/* __CATALOG_START__ */\n"
        f"const CATALOG = {json.dumps(catalog, indent=2, ensure_ascii=False)};\n"
        "/* __CATALOG_END__ */"
    )
    pattern = re.compile(r"/\* __CATALOG_START__ \*/.*?/\* __CATALOG_END__ \*/", re.DOTALL)
    if not pattern.search(plugin_src):
        raise SystemExit("Could not find __CATALOG_START__ / __CATALOG_END__ markers in plugin.js")
    updated = pattern.sub(lambda _: replacement, plugin_src, count=1)
    PLUGIN_PATH.write_text(updated, encoding="utf-8")
    print(f"Synced {len(catalog.get('strategies', []))} strategies into {PLUGIN_PATH}")


if __name__ == "__main__":
    main()
