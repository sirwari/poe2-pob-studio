#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VENDOR_DIR="${ROOT_DIR}/vendor"
POB_DIR="${POB_DIR:-${VENDOR_DIR}/PathOfBuilding-PoE2}"
RUNTIME_DIR="${POB_RUNTIME_DIR:-${VENDOR_DIR}/runtime-native}"
REGISTER_AGY=0
SKIP_CLONE=0

for arg in "$@"; do
  case "$arg" in
    --register-antigravity) REGISTER_AGY=1 ;;
    --use-existing-pob=*) POB_DIR="${arg#*=}"; SKIP_CLONE=1 ;;
    --help|-h)
      echo "Usage: ./setup.sh [--register-antigravity] [--use-existing-pob=/path/to/PathOfBuilding-PoE2]"
      exit 0
      ;;
  esac
done

echo "==> Setting up poe2-pob-studio in ${ROOT_DIR}"
mkdir -p "${VENDOR_DIR}"

# 1. Clone or update PathOfBuilding-PoE2
if [[ "${SKIP_CLONE}" -eq 0 ]]; then
  if [[ -d "${POB_DIR}/.git" ]]; then
    echo "==> Updating PathOfBuilding-PoE2 in ${POB_DIR}"
    git -C "${POB_DIR}" pull --ff-only || true
  elif [[ -d "${ROOT_DIR}/../PathOfBuilding-PoE2/src" ]]; then
    echo "==> Reusing sibling PathOfBuilding-PoE2 at ${ROOT_DIR}/../PathOfBuilding-PoE2"
    POB_DIR="$(cd "${ROOT_DIR}/../PathOfBuilding-PoE2" && pwd)"
    if [[ -x "${POB_DIR}/runtime-linux/bin/luajit" ]]; then
      RUNTIME_DIR="${POB_DIR}/runtime-linux"
    fi
  else
    echo "==> Cloning latest PathOfBuildingCommunity/PathOfBuilding-PoE2..."
    git clone --depth 1 https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2.git "${POB_DIR}"
  fi
fi

# 2. Build local LuaJIT 2.1 (with PoB #@ header patch) + lua-utf8.so
if [[ ! -x "${RUNTIME_DIR}/bin/luajit" ]] || [[ ! -f "${RUNTIME_DIR}/lib/lua-utf8.so" ]]; then
  echo "==> Building LuaJIT 2.1 and lua-utf8 into ${RUNTIME_DIR}"
  mkdir -p "${RUNTIME_DIR}/src"
  if [[ ! -d "${RUNTIME_DIR}/src/LuaJIT/.git" ]]; then
    git clone --depth 1 --branch v2.1 https://github.com/LuaJIT/LuaJIT.git "${RUNTIME_DIR}/src/LuaJIT"
  fi
  if [[ ! -d "${RUNTIME_DIR}/src/luautf8/.git" ]]; then
    git clone --depth 1 https://github.com/starwing/luautf8.git "${RUNTIME_DIR}/src/luautf8"
  fi

  # Patch LuaJIT lj_lex.c so PoB's `#@` file headers are skipped just like `#!`
  python3 - "${RUNTIME_DIR}/src/LuaJIT/src/lj_lex.c" <<'PY'
import sys
from pathlib import Path
p = Path(sys.argv[1])
txt = p.read_text(encoding="utf-8")
old = "if (ls->p < ls->pe && ls->p[0] == '!')"
new = "if (ls->p < ls->pe && (ls->p[0] == '!' || ls->p[0] == '@'))"
if old in txt:
    p.write_text(txt.replace(old, new, 1), encoding="utf-8")
PY

  JOBS="$(nproc 2>/dev/null || sysctl -n hw.ncpu 2>/dev/null || echo 4)"
  make -C "${RUNTIME_DIR}/src/LuaJIT" -j"${JOBS}"
  make -C "${RUNTIME_DIR}/src/LuaJIT" install PREFIX="${RUNTIME_DIR}"

  UNAME="$(uname -s)"
  if [[ "${UNAME}" == "Darwin" ]]; then
    cc -O2 -fPIC -bundle -undefined dynamic_lookup \
      -I"${RUNTIME_DIR}/include/luajit-2.1" \
      "${RUNTIME_DIR}/src/luautf8/lutf8lib.c" \
      -o "${RUNTIME_DIR}/lib/lua-utf8.so"
  else
    cc -O2 -fPIC -shared \
      -I"${RUNTIME_DIR}/include/luajit-2.1" \
      "${RUNTIME_DIR}/src/luautf8/lutf8lib.c" \
      -o "${RUNTIME_DIR}/lib/lua-utf8.so"
  fi
else
  echo "==> Using existing LuaJIT runtime at ${RUNTIME_DIR}"
fi

# 3. Create Python venv and install editable package
echo "==> Setting up Python environment in ${ROOT_DIR}/.venv"
if command -v uv >/dev/null 2>&1; then
  uv venv --clear "${ROOT_DIR}/.venv"
  uv pip install --python "${ROOT_DIR}/.venv/bin/python" -e "${ROOT_DIR}"
else
  python3 -m venv "${ROOT_DIR}/.venv"
  "${ROOT_DIR}/.venv/bin/pip" install --upgrade pip
  "${ROOT_DIR}/.venv/bin/pip" install -e "${ROOT_DIR}"
fi

# 4. Save local paths config (gitignored)
cat > "${ROOT_DIR}/.env" <<EOF
POB_DIR=${POB_DIR}
POB_RUNTIME_DIR=${RUNTIME_DIR}
EOF

# 5. Optional: register MCP server in Antigravity global mcp_config.json
if [[ "${REGISTER_AGY}" -eq 1 ]]; then
  CFG_DIR="${HOME}/.gemini/config"
  CFG_FILE="${CFG_DIR}/mcp_config.json"
  mkdir -p "${CFG_DIR}"
  "${ROOT_DIR}/.venv/bin/python" - "${CFG_FILE}" "${ROOT_DIR}" "${POB_DIR}" "${RUNTIME_DIR}" <<'PY'
import json, sys
from pathlib import Path

cfg_path = Path(sys.argv[1])
root_dir, pob_dir, runtime_dir = sys.argv[2], sys.argv[3], sys.argv[4]
data = {}
if cfg_path.exists():
    try:
        data = json.loads(cfg_path.read_text(encoding="utf-8"))
    except Exception:
        data = {}
servers = data.setdefault("mcpServers", {})
servers["pob-poe2"] = {
    "command": f"{root_dir}/.venv/bin/python",
    "args": ["-m", "poe2_pob_studio.mcp_server"],
    "env": {
        "POB_DIR": pob_dir,
        "POB_RUNTIME_DIR": runtime_dir,
    },
}
cfg_path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
print(f"==> Registered pob-poe2 MCP server in {cfg_path}")
PY
fi

echo ""
echo "Setup complete!"
echo "  Start Web UI : ./run-web.sh"
echo "  Start MCP    : ./run-mcp.sh"
echo "  Update PoB2  : git -C \"${POB_DIR}\" pull --ff-only"
