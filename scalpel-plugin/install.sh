#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PLUGIN_ID="poe2-farm-value"
SRC_DIR="$SCRIPT_DIR/$PLUGIN_ID"
SCALPEL_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/scalpel/plugins"
DEST_DIR="$SCALPEL_DIR/$PLUGIN_ID"

if command -v python3 >/dev/null 2>&1 && [[ -f "$SCRIPT_DIR/sync_catalog.py" ]]; then
  python3 "$SCRIPT_DIR/sync_catalog.py"
fi

mkdir -p "$DEST_DIR"
cp "$SRC_DIR/manifest.json" "$DEST_DIR/manifest.json"
cp "$SRC_DIR/plugin.js" "$DEST_DIR/plugin.js"

INSTALLED_JSON="$SCALPEL_DIR/installed.json"
python3 - "$INSTALLED_JSON" "$PLUGIN_ID" <<'PY'
import json
import sys
from pathlib import Path

path = Path(sys.argv[1])
pid = sys.argv[2]
items = []
if path.exists():
    try:
        items = json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        items = []
if not isinstance(items, list):
    items = []
if pid not in items:
    items.append(pid)
path.parent.mkdir(parents=True, exist_ok=True)
path.write_text(json.dumps(items), encoding="utf-8")
print(f"Registered '{pid}' in {path}")
PY

echo "Installed $PLUGIN_ID -> $DEST_DIR"
echo "Restart or reload Scalpel to activate the 'Farm Value' tab & overlay."
