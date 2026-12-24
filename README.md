# PoE2 PoB Studio

A portable, headless **Path of Building (Path of Exile 2)** toolkit with:

- **Interactive Local Web UI** (`http://localhost:8787`) — zoomable/pannable HTML5 Canvas passive skill tree (real PoE2 `1_0` geometry with click-to-allocate & DPS/EHP node power heatmaps), PoB stats sidebar, equipment paper-doll viewer + live item comparator, skill groups + support gem optimizer, configuration panel, **live Farming Strats tracker** (`poe.ninja` + `Trade2` tablets + PoB Build-Fit), and one-click PoB share code import/export.
- **Native Scalpel Plugin (`poe2-farm-value`)** — brings the live Farming Strats tracker straight into Scalpel as a tab & in-game overlay using Scalpel's native live prices plus automatic localhost sync with PoE2 PoB Studio for Trade2 tablet medians and PoB Build-Fit grades.
- **27-Tool MCP Server (`pob-poe2`)** — lets AI assistants (Antigravity, Claude Code, Cursor, etc.) run real PoB-PoE2 calculations instead of guessing.
- **One-Time GGG OAuth2 Character Importer** — pulls your live PoE2 characters directly from `api.pathofexile.com` using PoB-PoE2's official PKCE OAuth flow (`localhost:49082–49084`), saving a refresh token locally (`~/.config/pob-poe2-mcp/auth.json`).

## Quick Start (Windows)

Prerequisites: `git`, `python` (3.10+), and Visual Studio Build Tools with **Desktop development with C++** (`vcvars64.bat`).

```powershell
git clone <your-repo-url> poe2-pob-studio
cd poe2-pob-studio
.\setup.ps1 -RegisterAntigravity
```

Run the Web UI or MCP server on Windows:

```powershell
.\run-web.ps1
# Optional: .\run-web.ps1 --port 8787 --load C:\path\to\build.xml
.\run-mcp.ps1
```

## Quick Start (Linux / macOS)

Prerequisites: `git`, `python3`, `make`, and a C compiler (`gcc` or `clang`).

```bash
git clone <your-repo-url> poe2-pob-studio
cd poe2-pob-studio
./setup.sh --register-antigravity
```

What `./setup.sh` does automatically:
1. Clones the latest `PathOfBuildingCommunity/PathOfBuilding-PoE2` into `vendor/PathOfBuilding-PoE2` (or reuses an existing checkout if provided via `--use-existing-pob=...`).
2. Compiles LuaJIT 2.1 (with the `#@` header patch for PoB) and `lua-utf8.so` into `vendor/runtime-native/`.
3. Creates `.venv` and installs `poe2-pob-studio` (MCP SDK + Starlette + Uvicorn).
4. Optionally registers the `pob-poe2` MCP server in `~/.gemini/config/mcp_config.json`.

## Running the Web UI

```bash
./run-web.sh
# Optional: ./run-web.sh --port 8787 --load /path/to/build.xml
```

Then open **http://127.0.0.1:8787** in your browser.

## Installing the Native Scalpel Plugin (`PoE2 Farm Value`)

```bash
./scalpel-plugin/install.sh
```

This syncs `src/poe2_pob_studio/data/farming_strats.json` into `scalpel-plugin/poe2-farm-value/plugin.js`, installs it into `~/.config/scalpel/plugins/poe2-farm-value/`, and registers it in `~/.config/scalpel/plugins/installed.json`. Restart Scalpel to see the **Farm Value** tab and bind a hotkey for the in-game overlay.

- **Standalone mode:** Uses Scalpel's built-in live economy (`ctx.prices`) even when PoE2 PoB Studio is closed.
- **PoB Studio sync mode:** When `./run-web.sh` is running on `127.0.0.1:8787`, the plugin automatically pulls live GGG Trade2 rolled tablet medians, clickable Trade2 links, and live PoB Build-Fit scores (`S/A/B/C`) for your character.

## Connecting Your Path of Exile 2 Account (One-Time)

Either click **Import from PoE2 (GGG OAuth)** in the Web UI, or run:

```bash
./.venv/bin/python -m poe2_pob_studio.poe_auth login
```

Sign in on `pathofexile.com` and click **Authorize**. Your refresh token is stored with `0600` permissions in `~/.config/pob-poe2-mcp/auth.json` (never inside this repo).

## Using with MCP Clients

Add this to your MCP config (`~/.gemini/config/mcp_config.json` for Antigravity):

```json
{
  "mcpServers": {
    "pob-poe2": {
      "command": "/path/to/poe2-pob-studio/.venv/bin/python",
      "args": ["-m", "poe2_pob_studio.mcp_server"]
    }
  }
}
```

## Updating Path of Building-PoE2

```bash
git -C vendor/PathOfBuilding-PoE2 pull --ff-only
```

## Opening Builds in PoB Desktop GUI

You can click **Export PoB Code** in the Web UI (or call `pob_export_build`) and paste the share code directly into:
- **Path of Building-PoE2** (Windows / Wine / Lutris / Proton)
- **PoB Redux** (native Linux AppImage)
- **pobb.in** / **poe.ninja**
