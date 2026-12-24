# BRIEF — Solved Exile parity upgrade for PoE2 PoB Studio

## Context
- Repository: `/Users/claworg/.openclaw/workspace/poe2-pob-studio` (git repo, branch `main`).
- Product: local PoE2 Path of Building toolkit: Python Starlette REST API + vanilla-JS web UI (`src/poe2_pob_studio/static/`), a 27-tool MCP server, a LuaJIT bridge to PathOfBuilding-PoE2, and a live farming tracker.
- Reference studied: https://solvedexile.com (manual: https://app.solvedexile.com/manual) — a browser PoE1/PoE2 build planner. We want the best *locally feasible* ideas from it, adapted to our PoE2-only local app.
- Do NOT add accounts, cloud sync, payments, telemetry, PoE1 support, Twitch chat, Timeless Hunt, or anything requiring a hosted service.

## Hard constraints
- Local-only, PoE2-only. No new runtime Python dependencies (stdlib + existing starlette/uvicorn/mcp only). No JS frameworks, no bundler, no CDN assets. Keep the existing dark visual style.
- Do not rename or break existing REST endpoints or MCP tools. Existing features (tree, skills, items, config, farming, OAuth character import, MCP server) must keep working.
- No PathOfBuilding checkout / LuaJIT runtime exists on this machine. Do NOT run `setup.sh` and do NOT try to clone PathOfBuilding. Refactor `web_server.py` so importing it does not instantiate `PoBEngine` or start threads (lazy engine + injectable fake engine for tests). The module must import cleanly without `vendor/`.
- Do not commit or push; leave changes in the working tree for review.
- Write tests that run with the fake engine: `.venv/bin/python -m unittest discover -s tests -v` (venv already has starlette, uvicorn, mcp, httpx). Frontend must pass `node --check` for every JS file.
- Work incrementally, run tests as you go. If you run out of room, finish and verify the highest-priority items below and note what is incomplete in the final message.

## Features to implement (priority order)

### 1. Build Library (server-side persistence + UI)
- Store builds under `~/.config/pob-poe2-mcp/library/` (override with env `POB_STUDIO_LIBRARY_DIR`): `index.json` plus one `<id>.xml` per build. Atomic writes (temp file + `os.replace`), UUID ids, safe filenames, validate name (non-empty, trimmed, max 100 chars).
- Metadata per build: `id, name, notes, created_at, updated_at, class_name, ascendancy_name, level, passive_points_used, main_skill` (derive from exported XML / `get_stats` summary).
- REST:
  - `GET /api/library` → `{builds:[...]}` newest-updated first (metadata only, no XML).
  - `POST /api/library` `{name, notes?}` → save current engine build (export XML + stats) → `{build}`.
  - `PUT /api/library/{id}` `{name?, notes?, save_current?:bool}` → rename/update notes and optionally overwrite XML from current build.
  - `DELETE /api/library/{id}` → `{ok:true}`.
  - `POST /api/library/{id}/load` → load XML into engine (resets history, see #2) → `{ok:true}`.
  - `POST /api/library/{id}/duplicate` → copy with new id and " (copy)" name.
  - `POST /api/library/{id}/export` optional → `{pob_code, xml}`.
- UI: header "Builds" button opens a library drawer/panel: search, sort (name / updated), load, save current, rename, duplicate, delete (confirm), notes editor, current build name + unsaved indicator; `Ctrl+S` saves (updates loaded entry, or asks for a name for a new one). Track "loaded library id" client-side; any build import / character import clears it.

### 2. Edit History, Undo/Redo, Stat Deltas
- Server-side in-memory history for the engine session, max 100 snapshots. Each entry: `{index, label, at, stats, deltas}` where `stats` = {dps (combined or total), full_dps, life, energy_shield, armour, evasion, total_ehp, fire_res, cold_res, lightning_res, chaos_res} and `deltas` = current minus previous entry (same keys). Snapshot = exported build XML + stats; never expose XML in the list endpoint.
- Wrap every mutating route: `/api/tree/modify`, `/api/character`, `/api/skills/modify`, `/api/items/add` (equip), `/api/config`. Derive a human label per action (allow optional `label` in the request body): e.g. "Allocate 2 node(s)", "Deallocate node", "Set main skill", "Update skill group", "Equip item", "Update config". A first mutation creates a baseline entry (index 0, label "Initial") before recording the change. Import/character import/library load reset history to a single baseline entry named for what was loaded.
- REST: `GET /api/history` → `{entries, cursor}`; `POST /api/history/undo`; `POST /api/history/redo`; `POST /api/history/jump` `{index}`; `POST /api/history/reset` (index 0). Restoring = load snapshot XML into the engine. Each returns the updated `{entries, cursor}` (plus fresh state or rely on client refresh).
- UI: right-side (or left below sidebar) History panel, collapsible, listing label + DPS/EHP/life deltas colored green/red; click an entry to jump; Undo/Redo buttons + `Ctrl/⌘+Z` / `Ctrl/⌘+Shift+Z`; after any edit, sidebar stats briefly show the delta badge (fade after a few seconds).

### 3. Compare Builds
- `POST /api/compare` with one of `{library_id}`, `{pob_code}`, `{url}`, `{xml}`. Read-only: export current XML first, evaluate target by loading it (resolve URL/pob code first — reuse #4's resolver), gather target stats/tree/items/skills, then restore the current XML and engine state. Never touch history.
- Response: `{target:{name,class_name,ascendancy_name,level,main_skill}, current_stats:{...}, target_stats:{...}, deltas:{dps,life,energy_shield,armour,evasion,total_ehp,fire_res,cold_res,lightning_res,chaos_res}, tree:{added:[{id,name}], removed:[{id,name}]}, items:[{slot,current,target}], skills:[{label,changes:[...]}], restored:true}`. Sign convention: delta = current − target (document it in response/README). Tree names: use `get_tree_graph` id→name map or notable/keystone lists; travel nodes may be "#<id>".
- UI: Compare panel/tab: choose saved build from library or paste code/URL; render headline deltas + tree/gear/skills sections; Clear button.

### 4. Smarter import (auto-detect) + share links
- One paste box for `/api/build/import` accepting raw XML, PoB share code, or URL; auto-detect server-side. Extend URL fetching (reuse `poe_auth._http_request`) to support: `pobb.in`, `poe.ninja`, `pastebin.com` (use raw endpoint / extract from HTML), `poedb.tw/pob/...`, `poe2db.tw/pob/...`, `maxroll.gg/poe2/pob/...`. If fetched body is HTML, extract raw XML (`<PathOfBuilding...`) or a base64+zlib PoB code from it; otherwise use trimmed body. Clear, specific error messages for unsupported/failed URLs.
- `POST /api/build/inspect` `{input}` → decode without loading: `{name, class_name, ascendancy_name, level, main_skill?, format}` (XML metadata via `xml.etree.ElementTree`; do not resolve external entities). UI shows a one-line preview before confirming import (optional but preferred).
- Share link: UI button "Copy Share Link" → `origin + '/#build=' + encodeURIComponent(pob_code)`; on page load, if hash has `build=`, import it, then clear the hash. Keep existing "Copy PoB code".
- UI paste box accepts the auto-detected input; keep existing GGG OAuth import button.

### 5. Stat breakdown modal
- `GET /api/stat/breakdown?stat=<key>` → engine `get_stat_breakdown`. Make the key sidebar numbers (DPS, life, ES, armour, evasion, EHP, resistances, attributes) clickable; modal displays value, breakdown list, and modifiers (name, type, value, source) with safe escaping. Map display labels to PoB output keys (e.g. CombinedDPS, Life, EnergyShield, Armour, Evasion, TotalEHP, FireResist, Str...). Graceful empty state.

### 6. Config search / quick options
- `GET /api/config/options?search=&limit=100` → engine `get_config` with search/limit, returning `{active_inputs, matching_options}`. UI: search box above the Configuration tab that queries this endpoint (debounced), lists matching options with current value and an editable control (select when `options` present, otherwise text/number), applying via `POST /api/config` `{inputs:{...}}`. Keep the existing curated quick controls working. Clear search restores normal view.

### 7. Command palette + shortcuts + help
- `Ctrl/⌘+K` opens a command palette overlay that filters actions by text: open tabs (Tree, Skills, Items, Config, Farming), Import, Export PoB code, Copy share link, Save build, Open library, Undo, Redo, Compare build, Copy PoB code, Toggle fullscreen tree, Refresh farming, Help. Enter runs, arrows navigate, Escape closes.
- Shortcuts (ignored while typing in input/textarea/select): `Ctrl/⌘+S` save, `Ctrl/⌘+Z` undo, `Ctrl/⌘+Shift+Z` redo, `Ctrl/⌘+K` palette, `I` import, `C` copy PoB code, `F` fullscreen tree, `?` help, `Escape` closes overlays/fullscreen, `Alt+1..6` tabs. Help modal lists them.

### 8. Passive tree upgrades
- Fullscreen toggle button on the tree toolbar + `F` key (expands tree area over the workspace; Escape exits; canvas redraws/resizes correctly).
- Hover stat-preview: when hovering an unallocated node, debounce (~150ms) a call to the existing `/api/tree/evaluate` for that node and show DPS/EHP/life delta in the tooltip; failures are silent. Cancel/ignore stale responses.
- Smart pathing: only if the Lua bridge exposes a reliable shortest-path mechanism; otherwise skip and note it. Do not risk corrupt allocations. (Current `modify_tree` allocates one node per id.)

### 9. Responsive layout polish
- ≤900px: sidebar collapses/becomes a drawer, tabs scroll horizontally, panels stack, touch-friendly hit sizes. No desktop regression.

### 10. Docs & tests
- Update README with new features, shortcuts, API list, library location, and Compare delta convention.
- Tests under `tests/` (unittest + Starlette TestClient + fake engine injected; set `POB_STUDIO_LIBRARY_DIR` to a tempdir): library CRUD/atomic save/load/duplicate; history baseline/deltas/undo/redo/jump/reset across at least two mutation routes; compare diff + current build restored + history untouched; import detection for XML, pob code, pobb.in/pastebin/maxroll/poedb URL parsing and HTML extraction (mock `_http_request`); stat breakdown + config options routes; import hash handling is frontend-only (verify logic). Frontend: `node --check` all JS files.

## Suggested architecture
- New pure modules e.g. `library.py`, `history.py`, `build_ops.py` (import resolution, XML metadata, compare/diff helpers) so logic is unit-testable without HTTP; keep `web_server.py` thin. Reuse existing `encode_pob_code/decode_pob_code`, `fetch_build_site_code`, `_http_request`.
- Frontend: split new UI into separate plain JS files loaded after `app.js` if that keeps things manageable, or extend `app.js`; reuse existing `api()`, `toast()`, `refreshState/refreshAll`.
- Handle engine errors consistently (`_err`) and return JSON always.

## Acceptance (must pass)
1. `.venv/bin/python -m unittest discover -s tests -v` → all pass.
2. `node --check` passes for every `src/poe2_pob_studio/static/*.js`.
3. Web server imports and serves `/` + all endpoints with a fake engine injected, without PoB vendor files.
4. No unrelated files changed; no secrets; no git commit/push.
