# PoE2 PoB Studio — AI Agent MCP Runbook & Tool Registry (`pob-poe2`)

This document is both:
1. **A Human Setup & Registration Guide** for connecting AI assistants (Antigravity, Claude Desktop, Claude Code, Cursor, Windsurf, VS Code Copilot, OpenAI Codex) to `PoE2 PoB Studio` in one click.
2. **An Operational Runbook & Complete 33-Tool Registry for AI Agents** driving the real headless **Path of Building Community (Path of Exile 2)** calculation engine via MCP (`pob-poe2`).

> **MCP Resource URI:** Connected MCP agents can read this entire document dynamically at any time via `pob://runbook`.

---

## 1. Quick MCP Registration (Zero-Install Portable App or Source Checkout)

### Option A — One-Click Inside the App (Recommended)
1. Launch **PoE2 PoB Studio** (double-click `PoE2 PoB Studio.exe` / portable app, or run `./run-web.ps1` / `./run-web.sh`).
2. Click **AI / MCP** in the top bar (or press `Ctrl/⌘ + K` → `AI / MCP · Connect AI agents`).
3. Click **Connect All Detected AI Apps** (or click **Connect** on individual clients).
4. Restart or reload MCP servers in your AI client.

When registered from the **portable app**, AI clients invoke the bundled self-contained `poe2-pob-backend` binary directly — **no Python, Git, or compiler installation is required on the machine**.

### Option B — CLI One-Liner & Health Doctor

From the portable bundle's `resources/backend/` directory:
```powershell
.\poe2-pob-backend.exe register-mcp --doctor
.\poe2-pob-backend.exe register-mcp --register all
```

Or from a developer source checkout:
```bash
# Windows PowerShell
.\.venv\Scripts\python.exe -m poe2_pob_studio.mcp_register --doctor
.\.venv\Scripts\python.exe -m poe2_pob_studio.mcp_register --register all

# Linux / macOS
./.venv/bin/python -m poe2_pob_studio.mcp_register --doctor
./.venv/bin/python -m poe2_pob_studio.mcp_register --register all
```

Target specific clients with `--register antigravity claude-desktop cursor claude-code windsurf vscode codex`, print raw JSON with `--print-json`, or remove entries with `--unregister <client>`.

### Supported Client Config Locations

| Client ID | Application | Config Path | Root Key / Format |
| :--- | :--- | :--- | :--- |
| `antigravity` | Google Antigravity | `~/.gemini/config/mcp_config.json` | `mcpServers` (JSON) |
| `claude-desktop` | Claude Desktop | Win: `%APPDATA%\Claude\claude_desktop_config.json`<br>macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`<br>Linux: `~/.config/Claude/claude_desktop_config.json` | `mcpServers` (JSON) |
| `cursor` | Cursor | `~/.cursor/mcp.json` | `mcpServers` (JSON) |
| `claude-code` | Claude Code CLI | `~/.claude.json` | `mcpServers` (JSON) |
| `windsurf` | Windsurf | `~/.codeium/windsurf/mcp_config.json` | `mcpServers` (JSON) |
| `vscode` | VS Code (Copilot) | Win: `%APPDATA%\Code\User\mcp.json`<br>macOS: `~/Library/Application Support/Code/User/mcp.json`<br>Linux: `~/.config/Code/User/mcp.json` | `servers` (`"type": "stdio"`, JSON) |
| `codex` | OpenAI Codex CLI | `~/.codex/config.toml` | `[mcp_servers.pob-poe2]` (TOML) |

---

## 2. Golden Rules for AI Agents Operating on PoE2 Builds

1. **Never Estimate PoE2 Math from PoE1 Memory:**
   Path of Exile 2 has fundamentally different mechanics from PoE1:
   - **Damage Conversion** scales *only* with the final converted damage type (no PoE1 double-dipping across conversion chains).
   - **Spirit** replaces mana reservation for persistent buffs, heralds, meta-gems, and minions. Always verify `spirit_unreserved >= 0` after adding skills or swapping gear.
   - **Support Gem Uniqueness:** By default, a character can socket only **one copy of each support gem across the entire build** (unless a specific item/keystone overrides it).
   - **Attribute Travel Nodes:** Highway nodes on the PoE2 passive tree allow choosing Strength, Dexterity, or Intelligence (`default_attribute` / `attribute_overrides` in `pob_modify_tree`).
   - **Weapon Sets I / II (& Giant's Blood):** Characters can assign passives and skills per weapon set; two-handed melee weapons with Giant's Blood have doubled attribute requirements.
2. **Stateful In-Memory Session vs. Shared Build Library:**
   - The MCP server holds **one warm LuaJIT PoB-PoE2 session** in memory across tool calls.
   - Mutating tools (`pob_modify_tree`, `pob_add_item`, `pob_equip_item`, `pob_modify_skill_group`, `pob_set_config`, `pob_set_character`) modify the active in-memory build immediately.
   - Non-destructive what-if tools (`pob_evaluate_nodes`, `pob_rank_supports`, `pob_compare_item`, `pob_compare_builds`) **do not** alter the active build.
   - The local Studio library (`~/.config/pob-poe2-mcp/library/`) is shared between the desktop app and MCP! Use `pob_library_list` and `pob_library_load` to open a build the user saved in the desktop app, and call `pob_library_save` (ideally under a new name like `"<Build> (AI Optimized)"` unless asked to overwrite) so the user sees it immediately in their **Builds** drawer.
3. **Always Verify Post-Mutation Constraints:**
   After any mutation, call `pob_get_stats` and check:
   - Elemental resistances (`fire`, `cold`, `lightning` >= 75% cap unless surpassed max res) and `chaos` resistance.
   - `warnings` list (insufficient Str/Dex/Int for gems/gear, negative unreserved Spirit/Mana).
   - Correct `main_socket_group` / `main_active_skill` selection (avoid evaluating DPS while a utility curse or travel skill is selected as Main Skill!).

---

## 3. Complete 33-Tool MCP Registry (`pob-poe2`)

### Craft planning

Give the vision agent an item screenshot. Transcribe the exact base, item level and ordinary explicit mods in priority order. Confirm unclear text. Call **pob_plan_craft** with item_text, base, level, optional budget and prices in Ex. Report the first-hit minimum, deferred goals and unmatched lines. Prices are illustrative until supplied. Stop on a miss and reassess. No build mutation.

### A. Engine & Build Session Lifecycle (4 Tools)

| Tool | Mutates? | Key Arguments | Purpose & Return Summary |
| :--- | :---: | :--- | :--- |
| `pob_get_status` | No | *(none)* | Returns PoB-PoE2 version, tree version (`1_0`), and active build summary (`build_name`, `class_name`, `ascendancy_name`, `level`). |
| `pob_new_build` | **Yes** | `class_name?`, `ascendancy_name?`, `level=90`, `name="New PoE2 Build"` | Resets session to a clean PoE2 build for theorycrafting from scratch. |
| `pob_load_build` | **Yes** | `pob_code?`, `url?`, `xml_text?`, `file_path?`, `name?` | Loads a build from a PoB share code, URL (`pobb.in`, `poe.ninja`, `maxroll.gg`, `pastebin.com`, `poe2db.tw`), raw XML, or `.xml` path. |
| `pob_export_build` | No | `include_xml=False`, `save_path?` | Exports the active session as a shareable `pob_code` (URL-safe Base64+zlib), optional raw XML, and optional saved `.xml` file. |

### B. Shared Studio Build Library & Build Diff (4 Tools)

| Tool | Mutates? | Key Arguments | Purpose & Return Summary |
| :--- | :---: | :--- | :--- |
| `pob_library_list` | No | *(none)* | Lists all builds saved in PoE2 PoB Studio (`id`, `name`, `notes`, `class_name`, `ascendancy_name`, `level`, `main_skill`, `passive_points_used`, `updated_at`). |
| `pob_library_load` | **Yes** | `build_id` (UUID) | Loads a saved build from the shared Studio library into the active MCP engine session. |
| `pob_library_save` | Disk | `name`, `notes=""`, `build_id?` | Saves the active MCP build to the Studio library (omit `build_id` to create a new entry; pass `build_id` to overwrite an existing entry). |
| `pob_compare_builds` | No | `library_id?`, `pob_code?`, `url?`, `xml_text?` | Non-destructively diffs active build vs. target. Sign convention: **`deltas = current - target`**. Returns stat deltas, added/removed passives, slot gear diffs, and skill diffs. |

### C. Official GGG PoE2 OAuth & Live Character Import (5 Tools)

| Tool | Mutates? | Key Arguments | Purpose & Return Summary |
| :--- | :---: | :--- | :--- |
| `pob_auth_status` | No | *(none)* | Checks if local OAuth refresh token exists in `~/.config/pob-poe2-mcp/auth.json` and reports account username/expiry. |
| `pob_auth_start` | Auth | `open_browser=True`, `timeout_seconds=300` | Starts official PoB PKCE OAuth2 login (`localhost:49082-49084`) so the user can authorize character access on `pathofexile.com`. |
| `pob_auth_logout` | Auth | *(none)* | Deletes locally stored GGG OAuth tokens. |
| `pob_list_characters` | No | `realm="poe2"` | Lists characters (`name`, `class`, `level`, `league`) on the authenticated Path of Exile 2 account. |
| `pob_import_character` | **Yes** | `character_name`, `realm="poe2"`, `name?` | Pulls live tree, items, jewels, and skills for `character_name` from `api.pathofexile.com` into PoB-PoE2. |

### D. Character Metadata & Calculated Stats (3 Tools)

| Tool | Mutates? | Key Arguments | Purpose & Return Summary |
| :--- | :---: | :--- | :--- |
| `pob_set_character` | **Yes** | `name?`, `class_name?`, `ascendancy_name?`, `secondary_ascendancy_name?`, `level?`, `main_socket_group?`, `main_active_skill?`, `active_weapon_set?` | Changes character level, class/ascendancy, active weapon set (`1` or `2`), or which socket group/skill PoB evaluates for headline DPS. |
| `pob_get_stats` | No | `include_all_raw=False` | Primary stat snapshot: `summary`, `offence` (`combined_dps`, `full_dps`, `total_dps`, `hit_chance`, `crit_chance`, `crit_multi`, `speed`), `resources` (`life`, `energy_shield`, `mana`, `spirit`, unreserved pools), `defence` (`total_ehp`, `armour`, `evasion`, `block`, max hits), `resistances`, `attributes`, and `warnings`. |
| `pob_get_stat_breakdown` | No | `stat` (e.g. `"CombinedDPS"`, `"Life"`, `"TotalEHP"`, `"EnergyShield"`, `"Armour"`, `"Spirit"`) | Returns PoB's internal base/increased/more breakdown lines and exact modifier sources contributing to `stat`. |

### E. Passive Skill Tree & Node Power Finder (4 Tools)

| Tool | Mutates? | Key Arguments | Purpose & Return Summary |
| :--- | :---: | :--- | :--- |
| `pob_get_tree` | No | `include_all_ids=False` | Returns class/ascendancy, points used, allocated keystones, notables, ascendancy passives, jewel sockets, and optionally all raw node IDs. |
| `pob_search_nodes` | No | `query=""`, `node_type?`, `ascendancy?`, `only_unallocated=False`, `only_allocated=False`, `max_distance?`, `limit=25` | Searches PoE2 passive tree by node name or stat text, ordered by shortest path distance (`path_distance`) from current tree. |
| `pob_evaluate_nodes` | No | `nodes?`, `stat?`, `max_distance=8`, `include_path=True`, `include_keystones=True`, `sort_by="per_point"`, `limit=15` | **What-if heatmap calculator:** tests unallocated nodes within `max_distance`, computing exact total & per-point DPS/EHP/Life/ES gain including travel path cost. |
| `pob_modify_tree` | **Yes** | `allocate?`, `deallocate?`, `reset=False`, `default_attribute?` (`"Str"`\|`"Dex"`\|`"Int"`), `attribute_overrides?` | Allocates or deallocates passive nodes by ID or exact name, with PoE2 attribute selection on highway nodes. |

### F. Equipment, Jewels & What-If Item Comparator (4 Tools)

| Tool | Mutates? | Key Arguments | Purpose & Return Summary |
| :--- | :---: | :--- | :--- |
| `pob_get_items` | No | `include_unequipped=True` | Lists equipped gear across Weapon Sets I/II, flasks, charms, socketed jewels, and unequipped stash items in the build. |
| `pob_compare_item` | No | `raw_text?`, `unique_name?`, `slot_name?`, `stat?` | **What-if gear upgrade evaluator:** simulates equipping PoE2 Ctrl+C item text (or a PoB unique name) in `slot_name` and returns exact DPS, EHP, Life, ES, Spirit, and resistance deltas without altering the build. |
| `pob_add_item` | **Yes** | `raw_text?`, `unique_name?`, `slot_name?`, `jewel_node_id?`, `equip=True`, `active?` | Parses and adds a rare/crafted item (`raw_text`) or database unique (`unique_name`) and optionally equips it into `slot_name` or `jewel_node_id`. |
| `pob_equip_item` | **Yes** | `slot_name?`, `item_id?`, `active?`, `delete=False` | Equips an existing build `item_id` into `slot_name` (`0` to unequip), toggles flask/charm `active`, or deletes an item. |

### G. Skill Socket Groups & Support Gem Optimizer (3 Tools)

| Tool | Mutates? | Key Arguments | Purpose & Return Summary |
| :--- | :---: | :--- | :--- |
| `pob_get_skills` | No | *(none)* | Lists all socket groups (`index`, `label`, `slot`, `enabled`, `include_in_full_dps`, `is_main`) and gems (`name`, `level`, `quality`, `enabled`, `is_support`). |
| `pob_rank_supports` | No | `group_index?`, `stat?`, `quality=0`, `limit=15` | **What-if support optimizer:** tests every compatible PoE2 support gem in `group_index` (defaults to main skill) and ranks exact stat/DPS upgrades. |
| `pob_modify_skill_group` | **Yes** | `action` (`"create"`\|`"update"`\|`"delete"`), `group_index?`, `label?`, `gems?`, `add_gems?`, `remove_gems?`, `enabled?`, `include_in_full_dps?`, `set_as_main=False` | Creates, edits, or deletes a socket group and its active/support gems (gem dicts accept `{"name": "...", "level": 20, "quality": 20, "enabled": True}`). |

### H. Combat Configuration, Economy Build-Fit & Advanced Lua (5 Tools)

| Tool | Mutates? | Key Arguments | Purpose & Return Summary |
| :--- | :---: | :--- | :--- |
| `pob_get_config` | No | `search=""`, `limit=30` | Returns active combat config inputs (`active_inputs`), `custom_mods`, and searches PoB config option definitions (`matching_options`, e.g. `search="shock"`, `"rage"`, `"distance"`, `"leech"`). |
| `pob_set_config` | **Yes** | `inputs?` (dict), `custom_mods?`, `append_custom_mods=False` | Sets combat config variables (boss/pinnacle preset, shock, exposure, charges, distance, Wind Dancer/Scavenged Plating stages) or custom mod lines for unimplemented mechanics. |
| `pob_get_farming_strats` | No | `refresh=False`, `include_trade2=False` | Returns curated PoE2 endgame farming strategies priced via `poe.ninja` / Trade2 along with `build_fit` grades (`S`/`A`/`B`/`C`) tailored to the active build's DPS, EHP, chaos res, and speed. |
| `pob_search_data` | No | `category` (`"gems"`\|`"uniques"`\|`"bases"`\|`"classes"`), `query=""`, `gem_type?`, `limit=20` | Searches PoB-PoE2's internal game database so you always pass exact canonical gem, unique, base, and ascendancy names. |
| `pob_run_lua` | Opt | `code`, `recalc=False` | Escape hatch: runs a Lua snippet directly inside the live headless PoB `build` environment (`return ...`) when inspecting deep calcDB fields. |

---

## 4. Standard AI Agent Playbooks

### Playbook 1: Full Build Audit & Bottleneck Report
1. **Locate & Load Build:**
   - If the user gave a code/URL: call `pob_load_build(...)`.
   - If the user says *"check my build"* without a link: call `pob_library_list()` (or `pob_get_status()` to see if one is already loaded, or `pob_auth_status()` → `pob_list_characters()`).
2. **Collect Baseline Snapshot (Parallel Reads):**
   - Call `pob_get_stats()`, `pob_get_tree()`, `pob_get_skills()`, `pob_get_items(include_unequipped=False)`, and `pob_get_config()`.
3. **Sanity-Check Active Main Skill & Config:**
   - Verify `stats.summary.main_skill` is actually the build's primary damage skill. If PoB defaulted to a curse/herald/blink, call `pob_set_character(main_socket_group=...)` and re-fetch `pob_get_stats()`.
   - Check `active_inputs` in `pob_get_config()` for unrealistic padding (e.g., 50% Shock or max Rage on a build that cannot generate Rage) or missing baseline buffs.
4. **Run Non-Destructive Upgrade Scans:**
   - `pob_evaluate_nodes(stat="CombinedDPS", max_distance=7, sort_by="per_point", limit=10)`
   - `pob_evaluate_nodes(stat="TotalEHP", max_distance=7, sort_by="per_point", limit=10)`
   - `pob_rank_supports(limit=10)`
5. **Synthesize Report:**
   - Lead with **Warnings & Defensive Gaps** (uncapped resistances, low chaos res, Spirit/attribute deficits, low Physical/Chaos Max Hit).
   - Provide **Top 3 Passive Upgrades** (with node IDs, path cost, and exact +% DPS or EHP per point) and **Top Support Swaps** (checking that a recommended support isn't already socketed in another skill group!).

### Playbook 2: Evaluating a Trade / Crafted Item Upgrade
1. Ask for or extract the PoE2 item text (`Ctrl+C` from in-game or Trade2 copy button).
2. Call `pob_compare_item(raw_text=item_text, slot_name=target_slot)`.
   - For rings, test both `"Ring 1"` and `"Ring 2"`.
   - For dual-wield / weapon sets, test `"Weapon 1"` and `"Weapon 2"` (or `"Weapon 1 Swap"`).
3. If the item looks like an upgrade, also inspect whether replacing the old item drops Fire/Cold/Lightning Res below 75% or drops Str/Dex/Int below gem/gear thresholds:
   - You can temporarily equip via `pob_add_item(raw_text=..., slot_name=..., equip=True)` → inspect `pob_get_stats()["warnings"]` → and re-equip the original `item_id` via `pob_equip_item` if only previewing.

### Playbook 3: Passive Tree Respec / Level-Up Planning
1. Check current level and `passive_points_used` via `pob_get_stats()` and `pob_get_tree()`.
2. To find weak currently-allocated notables to Trim:
   - Inspect edge notables in `pob_get_tree()`, test deallocating candidates with `pob_modify_tree(deallocate=[...])`, compare `pob_get_stats()`, and re-allocate if they were load-bearing.
3. To spend `N` free points:
   - Run `pob_evaluate_nodes(max_distance=N, sort_by="per_point", include_path=True)`.
   - When allocating paths containing PoE2 attribute highway nodes, pass `default_attribute="Str"` / `"Dex"` / `"Int"` matching whichever attribute the build needs most!
4. Save the finished variant cleanly with `pob_library_save(name="<Original Name> (Optimized)", notes="Summary of passive & gem changes")` and return `pob_export_build()["pob_code"]`.

### Playbook 4: "Why Does My Character Do Less DPS Than the Guide?"
1. Load the user's character (`pob_import_character` or `pob_load_build`).
2. Call `pob_compare_builds(url=<guide_url>)` (or `pob_code=<guide_code>`).
   - Remember: `deltas` are `current - target` (negative `deltas.dps` means the user is behind the guide).
3. Inspect the 4 usual culprits returned in `pob_compare_builds`:
   - **Skill levels & quality / missing support gem** (`skills` diff).
   - **Missing keystones or ascendancy nodes** (`tree.removed`).
   - **Weapon base flat damage / crit / +gem levels** (`items` diff).
   - **Configuration inflation in the guide** (load the guide briefly or inspect `pob_get_stat_breakdown(stat="CombinedDPS")` to see which `More` multipliers or enemy debuffs account for the gap).

---

## 5. Built-In MCP Prompts & Resources

- **Resource `pob://runbook`** — Returns this full Markdown runbook and 33-tool registry.
- **Prompt `audit_poe2_build(source="")`** — Structured prompt workflow for an end-to-end PoE2 build audit.
- **Prompt `optimize_poe2_passives(points_budget=5, focus="CombinedDPS")`** — Structured workflow for passive tree point-efficiency optimization.
- **Prompt `evaluate_poe2_gear(item_text, slot_name="")`** — Structured workflow for evaluating a PoE2 trade item swap.

### Dropped gear and upgrade searches

For a dropped item use pob_plan_craft with optimize_drop=true, full English item_text, exact league, budget in Ex and depth 1–3. Supply up to three explicit target groups. Request a sensitivity run with miss_penalty_pct when open affixes carry value. Report the seller count, quoted spread, assumed unit prices, chance model, loss_chance and worst_net. Treat insufficient evidence as a reason to withhold a trade recommendation. Report estimated odds as such.

To find upgrades use pob_compare_item with search containing league, base, slot, budget, metric, min_ehp, min_res and optional group and minimum. Use an equipped base and slot from pob_get_items. This checks up to ten market offers per search. Show the candidate text, listing link and PoB deltas. Ask before changing the build.
