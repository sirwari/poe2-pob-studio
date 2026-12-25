#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DESKTOP_DIR="${ROOT_DIR}/desktop"
STAGE_DIR="${DESKTOP_DIR}/.stage"
OUT_ROOT="${ROOT_DIR}/dist-portable"

echo "==> [1/5] Checking local PoB-PoE2 + LuaJIT runtime + Python .venv..."
VENV_PY="${ROOT_DIR}/.venv/bin/python"
if [[ ! -x "${VENV_PY}" ]] || [[ ! -f "${ROOT_DIR}/vendor/PathOfBuilding-PoE2/src/Launch.lua" ]] || [[ ! -x "${ROOT_DIR}/vendor/runtime-native/bin/luajit" ]]; then
  "${ROOT_DIR}/setup.sh"
fi

echo "==> [2/5] Installing PyInstaller & generating desktop app icons..."
if command -v uv >/dev/null 2>&1; then
  uv pip install --python "${VENV_PY}" "pyinstaller>=6.10.0" -e "${ROOT_DIR}"
else
  "${VENV_PY}" -m pip install "pyinstaller>=6.10.0" -e "${ROOT_DIR}"
fi
"${VENV_PY}" "${ROOT_DIR}/packaging/generate_icon.py"

echo "==> [3/5] Freezing standalone Python backend (poe2-pob-backend)..."
rm -rf "${STAGE_DIR}"
mkdir -p "${STAGE_DIR}"
"${VENV_PY}" -m PyInstaller \
  --noconfirm \
  --clean \
  --onedir \
  --name poe2-pob-backend \
  --distpath "${STAGE_DIR}/_pydist" \
  --workpath "${ROOT_DIR}/build/pyinstaller" \
  --specpath "${ROOT_DIR}/build/pyinstaller" \
  --collect-data poe2_pob_studio \
  --collect-submodules uvicorn \
  --collect-submodules mcp.server \
  --collect-submodules anyio \
  --hidden-import poe2_pob_studio.web_server \
  --hidden-import poe2_pob_studio.mcp_server \
  --hidden-import poe2_pob_studio.mcp_register \
  "${ROOT_DIR}/src/poe2_pob_studio/standalone.py"

mv "${STAGE_DIR}/_pydist/poe2-pob-backend" "${STAGE_DIR}/backend"
rm -rf "${STAGE_DIR}/_pydist"

echo "==> [4/5] Staging slim LuaJIT runtime & PathOfBuilding-PoE2 game data..."
mkdir -p "${STAGE_DIR}/lua" "${STAGE_DIR}/vendor/runtime-native" "${STAGE_DIR}/vendor/PathOfBuilding-PoE2/runtime"
cp "${ROOT_DIR}/lua/MCPBridge.lua" "${STAGE_DIR}/lua/MCPBridge.lua"
cp -R "${ROOT_DIR}/vendor/runtime-native/bin" "${STAGE_DIR}/vendor/runtime-native/bin"
cp -R "${ROOT_DIR}/vendor/runtime-native/lib" "${STAGE_DIR}/vendor/runtime-native/lib"
cp -R "${ROOT_DIR}/vendor/PathOfBuilding-PoE2/src" "${STAGE_DIR}/vendor/PathOfBuilding-PoE2/src"
find "${STAGE_DIR}/vendor/PathOfBuilding-PoE2/src/TreeData" -type f \( -name '*.zst' -o -name '*.png' -o -name '*.jpg' -o -name '*.dds' \) -delete 2>/dev/null || true
rm -rf "${STAGE_DIR}/vendor/PathOfBuilding-PoE2/src/Export"
cp -R "${ROOT_DIR}/vendor/PathOfBuilding-PoE2/runtime/lua" "${STAGE_DIR}/vendor/PathOfBuilding-PoE2/runtime/lua"

echo "==> [5/5] Packaging zero-install portable Electron desktop app..."
pushd "${DESKTOP_DIR}" >/dev/null
if [[ ! -d "node_modules/electron" ]]; then
  npm install
fi
if [[ "$(uname -s)" == "Darwin" ]]; then
  npm run dist:mac
else
  npm run dist:linux
fi
popd >/dev/null

mkdir -p "${OUT_ROOT}"
cp -R "${DESKTOP_DIR}/dist/"* "${OUT_ROOT}/" 2>/dev/null || true
cp "${ROOT_DIR}/docs/MCP_AGENT_RUNBOOK.md" "${OUT_ROOT}/MCP_AGENT_RUNBOOK.md"
echo "==> Portable build artifacts ready in ${OUT_ROOT}"
