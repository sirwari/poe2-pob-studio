# PoE2 PoB Studio

A portable, headless **Path of Building (Path of Exile 2)** toolkit with:

- **Zero-Install Portable Desktop App (Electron)** — double-click `PoE2 PoB Studio.exe` (or `AppImage` / `.app`) and the app window pops straight open. Bundles Chromium, Python, compiled LuaJIT, and `PathOfBuilding-PoE2` so friends need **zero** dependencies or installation wizards.
- **Interactive Local UI** (`http://localhost:8787` or native desktop window) — zoomable/pannable HTML5 Canvas passive skill tree (real PoE2 `1_0` geometry with click-to-allocate & DPS/EHP node power heatmaps), PoB stats sidebar, equipment paper-doll viewer + live item comparator, skill groups + support gem optimizer, configuration panel, **live Farming Strats tracker** (`poe.ninja` + `Trade2` tablets + PoB Build-Fit), and one-click PoB share code import/export.
- **One-Click MCP AI Integration + 33-Tool Server (`pob-poe2`)** — click **AI / MCP** in the top bar (or run `poe2-pob-mcp-register --register all`) to connect Antigravity, Claude Desktop, Claude Code, Cursor, Windsurf, VS Code Copilot, and OpenAI Codex to real PoB-PoE2 math and your shared Builds library. Full agent guide: [docs/MCP_AGENT_RUNBOOK.md](docs/MCP_AGENT_RUNBOOK.md).
- **Native Scalpel Plugin (`poe2-farm-value`)** — brings the live Farming Strats tracker straight into Scalpel as a tab & in-game overlay using Scalpel's native live prices plus automatic localhost sync with PoE2 PoB Studio for Trade2 tablet medians and PoB Build-Fit grades.
- **One-Time GGG OAuth2 Character Importer** — pulls your live PoE2 characters directly from `api.pathofexile.com` using PoB-PoE2's official PKCE OAuth flow (`localhost:49082–49084`), saving a refresh token locally (`~/.config/pob-poe2-mcp/auth.json`).

## Portable One-Click Desktop App (For Friends — No Installation)

If a friend received `PoE2-PoB-Studio-Portable-win64.zip`:
1. Unzip anywhere (Desktop, Downloads, or USB drive).
2. Double-click **`PoE2 PoB Studio.exe`**. The window opens immediately—no Python, Node.js, Git, or installer required.
3. *(Optional)* Click **AI / MCP** in the top bar → **Connect All Detected AI Apps** to give Claude, Cursor, Antigravity, Windsurf, VS Code, or Codex full PoB-PoE2 calculation tools powered directly by the portable bundle.
4. *(Optional USB mode)* Create an empty `portable-data` folder next to `PoE2 PoB Studio.exe` to store saved builds and OAuth tokens inside the portable folder instead of `~/.config/pob-poe2-mcp/`.

### Building the Portable App from Source

```powershell
# Windows (freezes Python via PyInstaller, bundles LuaJIT + PoB-PoE2, packages Electron portable folder + .zip)
.\build-portable.ps1
# Optional single-file self-extracting .exe: .\build-portable.ps1 -SingleFileExe
```

```bash
# Linux / macOS (produces portable AppImage / tar.gz / macOS zip in dist-portable/)
./build-portable.sh
```

On Windows, you can also double-click **`Launch PoE2 PoB Studio.bat`** in the repo root at any time to open the app in one click.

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

## Working with builds

**Builds** opens your local library. Save the current build, search names and notes, sort by name or last update, or load, duplicate, rename and delete entries. **Save** updates the entry you last loaded or saved in this page. **Save as new** keeps the original. Imports detach the current build from the library so the next save asks for a name. The **Unsaved** marker tracks edits since the last save or load.

The default location is `~/.config/pob-poe2-mcp/library/`. Set `POB_STUDIO_LIBRARY_DIR` before launching to change it. Back up the entire directory, including `index.json` and the UUID-named XML files. Each file is written through a temporary file and an atomic replacement. Names are trimmed and limited to 100 characters.

**History** below the sidebar stats keeps up to 100 snapshots in memory for the web server's shared engine session. Click an entry to jump or use Undo and Redo. Reset returns to the oldest retained snapshot. Editing after undo discards later entries. Loading a build or importing a character starts a new timeline. Restarting clears history. The library persists. Each history row shows the change from the preceding snapshot. Badges on the sidebar briefly show what changed after edits or navigation.

**Compare Builds** accepts a library entry, XML, share code or supported URL. All deltas are **current minus target**. For example, +200 life means the current build has 200 more life. Added nodes belong only to the current build, removed nodes only to the target. Gear is compared by equipped slot and skills by socket group position. The server temporarily loads the target, restores the original XML and name, and leaves history untouched.

**Import** previews a PoB code, XML or URL before loading. Supported links include `pobb.in`, `poe.ninja/poe2/pob/`, `pastebin.com`, `poedb.tw/pob/`, `poe2db.tw/pob/` and `maxroll.gg/poe2/pob/`. URL imports contact the selected site and require a raw build or XML/code embedded in the returned HTML. Pages that generate the build only after running JavaScript may need a pasted code. The web importer limits fetched pages and decoded share codes to 16 MiB each. **PoE2 Import** still opens GGG character import.

**Export PoB** offers **Copy PoB Code** and **Copy Share Link**. The link carries the full build in `#build=` and opens Studio at your current origin. A recipient needs Studio running at that address. Opening the link loads the build automatically and clears the fragment. Share only builds you intend others to read.

Click sidebar numbers for PoB stat breakdowns and modifier sources. Search **Configuration** for additional inputs and clear the search to return to the quick controls. Hover an unallocated passive to estimate DPS, EHP and life including its path when available. Allocation still uses the bridge's existing per-node operation. On small screens, open **Stats** for the sidebar and scroll the tab strip horizontally.

### Keyboard shortcuts

| Keys | Action |
| --- | --- |
| Ctrl/⌘ K | Search commands, navigate with arrows and run with Enter |
| Ctrl/⌘ S | Save build |
| Ctrl/⌘ Z / Ctrl/⌘ Shift Z | Undo / redo |
| Alt 1–6 | Tree, skills, items, configuration, farming, compare |
| I / C | Import / copy current PoB code |
| F | Toggle fullscreen tree |
| ? / Escape | Show shortcuts / close overlay or fullscreen |

Typing in a field keeps its native shortcuts. Escape still closes overlays.

### Local REST API

Send JSON to the local web server. Errors include an `error` message. The web session is shared across tabs. Keep the server bound to localhost.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/library` | Metadata sorted by most recent update |
| POST | `/api/library` | Save current XML with `name` and optional `notes` |
| PUT | `/api/library/{id}` | Update `name` or `notes`, optionally `save_current: true` |
| DELETE | `/api/library/{id}` | Remove the entry and XML |
| POST | `/api/library/{id}/load`, `/api/library/{id}/duplicate`, `/api/library/{id}/export` | Load, copy or export the saved entry |
| GET | `/api/history` | Public entries and cursor, excluding snapshot XML |
| POST | `/api/history/undo`, `/api/history/redo`, `/api/history/jump`, `/api/history/reset` | Restore a snapshot. Jump accepts `{"index": 2}` |
| POST | `/api/compare` | One of `library_id`, `pob_code`, `url`, `xml` or auto-detected `input` |
| POST | `/api/build/inspect`, `/api/build/import` | Preview or load `{"input": "..."}`. Also accepts `pob_code`, `url` or `xml` |
| GET | `/api/build/export`, `/api/state` | Current XML and code, or full UI state |
| GET | `/api/stat/breakdown?stat=Life` | Output value, breakdown and modifiers |
| GET | `/api/config/options?search=rage&limit=100` | Active inputs and matching options |
| POST | `/api/config`, `/api/character`, `/api/tree/modify`, `/api/skills/modify`, `/api/items/add` | Tracked edits with optional `label`. Skill group labels also name the group |
| GET | `/api/tree/graph`, `/api/farming`, `/api/auth/status`, `/api/auth/characters` | Tree, farming and OAuth reads |
| POST | `/api/tree/evaluate`, `/api/skills/rank-supports`, `/api/items/compare` | Evaluate candidates without adding history |
| POST | `/api/farming/refresh`, `/api/auth/start`, `/api/auth/logout`, `/api/auth/import-character` | Economy refresh and OAuth actions |

### Testing without LuaJIT

`poe2_pob_studio.web_server.create_app(engine=fake)` accepts an engine implementing `call(method, params=None)`. The tests use Starlette TestClient with httpx, temporary libraries and mocked build sites. No vendor checkout is needed.

```bash
.venv/bin/python -m unittest discover -s tests -v
for file in src/poe2_pob_studio/static/*.js; do node --check "$file" || exit 1; done
```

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

## Connecting AI Agents via MCP (`pob-poe2`)

See the full **[AI Agent MCP Runbook & 33-Tool Registry](docs/MCP_AGENT_RUNBOOK.md)** for tool schemas and optimization playbooks.

- **In-App One-Click:** Open PoE2 PoB Studio → click **AI / MCP** in the top bar → click **Connect All Detected AI Apps** (or connect individual clients).
- **CLI One-Liner & Health Doctor:**
  ```powershell
  # Windows
  .\.venv\Scripts\python.exe -m poe2_pob_studio.mcp_register --doctor
  .\.venv\Scripts\python.exe -m poe2_pob_studio.mcp_register --register all
  ```
  ```bash
  # Linux / macOS
  ./.venv/bin/python -m poe2_pob_studio.mcp_register --doctor
  ./.venv/bin/python -m poe2_pob_studio.mcp_register --register all
  ```

Supported out of the box: **Google Antigravity**, **Claude Desktop**, **Claude Code CLI**, **Cursor**, **Windsurf**, **VS Code (GitHub Copilot)**, and **OpenAI Codex CLI**.

## Updating Path of Building-PoE2

```bash
git -C vendor/PathOfBuilding-PoE2 pull --ff-only
```

## Opening Builds in PoB Desktop GUI

You can click **Export PoB Code** in the Web UI (or call `pob_export_build`) and paste the share code directly into:
- **Path of Building-PoE2** (Windows / Wine / Lutris / Proton)
- **PoB Redux** (native Linux AppImage)
- **pobb.in** / **poe.ninja**

## Workspace and recovery

Open **Workspace** to log farming sessions, attach guides to saved builds, compare live rare upgrades, and restore one of the most recent 20 checkpoints. The farming log uses total session cost and loot. Current Ex conversion requires a loaded economy snapshot. A missing required price excludes a strategy from hourly ranking.

The first library operation imports the existing JSON index and XML files into `studio.sqlite`. SQLite is authoritative. XML and JSON copies are maintained for compatibility. Back up the entire library directory before downgrading.

**Find upgrades** uses the signed-in desktop account. It checks up to ten low-price listings for the equipped base and runs each supported candidate through the current PoB build. Check the item text, requirements, sockets and trade listing before buying. Artwork is loaded from PoE CDN links supplied by character imports and Trade2. The offline fallback uses local symbols.

**Crafting** includes a manual bench with an undo stack, checkpoint, directed rolls, essence mappings from PoB, and repeated independent roll trials. Enter the revealed desecration modifier or final corrupted text from the game. Prices are illustrative until edited. Choose a miss penalty to stress-test open affix value. Zero assumes unchanged same-rarity value. Estimated probabilities use uniform available tiers unless measured counts are supplied through MCP.

## Hosted accounts and build sync

Use a single server worker behind an HTTPS reverse proxy. Keep the upstream on loopback. Provision `POB_STUDIO_USERS` in the server environment as a JSON object mapping lowercase account IDs to unique random secrets of at least 20 characters. Use `POB_HOSTED_ROOT` to select a persistent writable data directory. Each account gets a separate library, recovery log, guides, runs and PoB session. The desktop OAuth, Trade2 search and machine configuration actions are local-only.

```powershell
.venv/Scripts/python -m poe2_pob_studio.web_server --hosted --host 127.0.0.1 --port 8790
```

On the desktop set `POB_SYNC_URL` to the final HTTPS origin and `POB_SYNC_AUTH` to the provisioned username and secret joined by a colon. Restart the desktop app. **Workspace → Recovery & sync → Sync saved builds** transfers saved builds in both directions. Each distinct name, notes and XML combination is preserved as a version. Deletions stay local. Guides, run history, unsaved edits and OAuth credentials stay on their original device. Sync is manual. Keep credentials outside the project and the portable ZIP.
