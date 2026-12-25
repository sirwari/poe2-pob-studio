"""MCP Server for Path of Building (Path of Exile 2)."""

from __future__ import annotations

import atexit
from pathlib import Path
from typing import Any

from mcp.server.mcpserver import MCPServer

from .build_ops import capture_build, compare, resolve
from .engine import PoBEngine, decode_pob_code, encode_pob_code
from .farming import FarmingTracker
from .library import Library
from .mcp_register import load_runbook_markdown
from .poe_auth import (
    clear_tokens,
    fetch_build_site_code,
    fetch_character,
    list_characters,
    oauth_manager,
)

mcp = MCPServer(
    name="pob-poe2",
    title="Path of Building (PoE2)",
    instructions=(
        "Direct interface to the real Path of Building Community (Path of Exile 2) "
        "calculation engine and local PoE2 PoB Studio build library. Always use these "
        "tools instead of estimating PoE2 DPS, EHP, Spirit, conversion, resistances, or "
        "passive/item/support-gem deltas. State persists across calls in a warm LuaJIT "
        "session until you call pob_new_build, pob_load_build, pob_library_load, or "
        "pob_import_character. Read resource pob://runbook for full playbooks."
    ),
)

_engine_instance: PoBEngine | None = None
_farming_instance: FarmingTracker | None = None


def _get_engine() -> PoBEngine:
    global _engine_instance
    if _engine_instance is None:
        _engine_instance = PoBEngine()
        atexit.register(_engine_instance.close)
    return _engine_instance


def _get_farming() -> FarmingTracker:
    global _farming_instance
    if _farming_instance is None:
        _farming_instance = FarmingTracker()
        atexit.register(_farming_instance.stop)
    return _farming_instance


@mcp.resource("pob://runbook")
def pob_agent_runbook() -> str:
    """Comprehensive PoE2 PoB Studio runbook, tool registry, and optimization playbooks for AI agents."""
    return load_runbook_markdown()


@mcp.prompt()
def audit_poe2_build(source: str = "") -> str:
    """Full diagnostic audit of a Path of Exile 2 build (defences, Spirit, DPS bottlenecks, and top upgrades)."""
    target = f"First load `{source}` using `pob_load_build` (or `pob_library_load` if it matches a saved build)." if source else "Inspect the currently active build (or check `pob_library_list` if blank)."
    return (
        f"{target}\n"
        "Then perform a deterministic PoE2 build audit:\n"
        "1. Call `pob_get_stats`, `pob_get_tree`, `pob_get_skills`, `pob_get_items`, and `pob_get_config`.\n"
        "2. Check critical red flags: uncapped elemental resistances (<75%), negative/low chaos res, over-reserved Spirit or attribute deficits in warnings, disabled main skill or missing combat config flags.\n"
        "3. Run `pob_evaluate_nodes(stat='CombinedDPS', sort_by='per_point', limit=10)` and `pob_evaluate_nodes(stat='TotalEHP', sort_by='per_point', limit=10)`.\n"
        "4. Run `pob_rank_supports(limit=10)` on the main skill group.\n"
        "5. Present exact numbers and ranked actionable upgrades without modifying the user's saved build unless asked."
    )


@mcp.prompt()
def optimize_poe2_passives(points_budget: int = 5, focus: str = "CombinedDPS") -> str:
    """Find the highest efficiency passive tree allocations or respecs within a point budget."""
    return (
        f"Optimize the active PoE2 build's passive tree for `{focus}` with a budget of {points_budget} passive point(s):\n"
        "1. Baseline current stats with `pob_get_stats` and `pob_get_tree`.\n"
        f"2. Run `pob_evaluate_nodes(stat='{focus}', max_distance={max(points_budget + 3, 8)}, sort_by='per_point', limit=20)`.\n"
        "3. Verify attribute requirements before recommending travel-node changes, and report exact per-point and total deltas."
    )


@mcp.prompt()
def evaluate_poe2_gear(item_text: str, slot_name: str = "") -> str:
    """Compare a candidate PoE2 trade/crafted item against currently equipped gear."""
    slot_arg = f", slot_name='{slot_name}'" if slot_name else ""
    return (
        "Evaluate this candidate PoE2 item using `pob_compare_item`:\n\n"
        f"```\n{item_text}\n```\n\n"
        f"Call `pob_compare_item(raw_text=..., ...{slot_arg})` and check DPS, TotalEHP, Life/ES, Spirit, "
        "elemental/chaos resistances, and whether unequipping the old item breaks any gem/gear attribute requirements."
    )


@mcp.tool()
def pob_plan_craft(item_text: str, base: str = "", level: int | None = None,
                   budget: float | None = None, prices: dict[str, float] | None = None,
                   dropped: bool = False, sell_ex: float | None = None,
                   routes: list[dict[str, Any]] | None = None,
                   optimize_drop: bool = False, league: str = "", targets: list[str] | None = None,
                   depth: int = 3, observations: dict[str, int] | None = None,
                   miss_penalty_pct: float = 0) -> dict:
    """Set optimize_drop=True for automatic Trade2 comparable pricing and up to three
    adaptive orb uses. Pass league, full English clipboard text, budget in Ex and optional
    targets (up to three group names). Optional observations are independent counts per
    eligible tier ID from the same pool. Report pricing coverage and odds limitations.
    For sell versus upgrade set dropped=True and pass the full English item text.
    First inspect candidates. Then supply current league comparable sale value sell_ex and
    routes with action, target (candidate group), cost (Ex), chance (0-100 percent),
    hit and miss (conditional mean resale values in Ex). Compare gains and downside.
    Cite trade evidence and probability sources. Never invent missing inputs.
    For a clean-base plan, transcribe a screenshot into English explicit affixes, highest priority first,
    one per line. Supply exact base and item level. Flag unreadable rolls to the user.
    Budget and optional Base, Transmute, Augment, Regal, Exalt prices are in Ex.
    Report deferred and unmatched lines. Random steps are conditional, never guaranteed.
    """
    if optimize_drop:
        from .resale import optimize
        return optimize(item_text, league, budget, targets, depth, prices, observations, miss_penalty_pct)
    if dropped:
        from .appraisal import appraise
        return appraise(item_text, sell_ex, routes, budget)
    from .craft import plan
    return plan(item_text, base, level, budget, prices)


@mcp.tool()
def pob_get_status() -> dict[str, Any]:
    """Get PoB-PoE2 engine version, passive tree version, and active build summary."""
    return _get_engine().call("get_status")


@mcp.tool()
def pob_new_build(
    class_name: str | None = None,
    ascendancy_name: str | None = None,
    level: int = 90,
    name: str = "New PoE2 Build",
) -> dict[str, Any]:
    """Create a fresh blank PoE2 build with optional class, ascendancy, level, and name."""
    return _get_engine().call(
        "new_build",
        {
            "class_name": class_name,
            "ascendancy_name": ascendancy_name,
            "level": level,
            "name": name,
        },
    )


@mcp.tool()
def pob_load_build(
    pob_code: str | None = None,
    url: str | None = None,
    xml_text: str | None = None,
    file_path: str | None = None,
    name: str | None = None,
) -> dict[str, Any]:
    """Load a PoE2 build from a PoB share code, pobb.in/poe.ninja/maxroll/pastebin/poe2db URL, raw XML string, or local .xml file path."""
    if file_path:
        p = Path(file_path).expanduser().resolve()
        xml = p.read_text(encoding="utf-8")
        build_name = name or p.stem
    elif url:
        try:
            xml, info = resolve({"url": url, **({"name": name} if name else {})})
            build_name = name or info.get("name") or "Imported Build"
        except Exception:
            code = fetch_build_site_code(url)
            xml = decode_pob_code(code)
            build_name = name or "Imported Build"
    elif pob_code:
        xml = decode_pob_code(pob_code)
        build_name = name or "Imported Build"
    elif xml_text:
        xml = xml_text
        build_name = name or "Imported Build"
    else:
        raise ValueError("Provide one of: pob_code, url, xml_text, or file_path")
    return _get_engine().call("load_build_xml", {"xml": xml, "name": build_name})


@mcp.tool()
def pob_auth_start(open_browser: bool = True, timeout_seconds: int = 300) -> dict[str, Any]:
    """Start one-time Path of Exile OAuth2 PKCE login (localhost:49082-49084)."""
    return oauth_manager.start(open_browser=open_browser, timeout_seconds=timeout_seconds)


@mcp.tool()
def pob_auth_status() -> dict[str, Any]:
    """Check whether Path of Exile OAuth credentials are saved and ready for character import."""
    return oauth_manager.status()


@mcp.tool()
def pob_auth_logout() -> dict[str, Any]:
    """Remove saved local Path of Exile OAuth tokens."""
    clear_tokens()
    return {"authenticated": False, "message": "Cleared saved Path of Exile OAuth tokens."}


@mcp.tool()
def pob_list_characters(realm: str = "poe2") -> dict[str, Any]:
    """List characters on your authenticated Path of Exile account (default realm='poe2')."""
    chars = list_characters(realm=realm)
    return {
        "realm": realm,
        "count": len(chars),
        "characters": [
            {
                "name": c.get("name"),
                "class": c.get("class"),
                "level": c.get("level"),
                "league": c.get("league"),
                "realm": c.get("realm"),
            }
            for c in chars
        ],
    }


@mcp.tool()
def pob_import_character(
    character_name: str,
    realm: str = "poe2",
    name: str | None = None,
) -> dict[str, Any]:
    """Download a character directly from the official Path of Exile 2 OAuth API and load it into PoB-PoE2."""
    char_payload = fetch_character(character_name=character_name, realm=realm)
    return _get_engine().call(
        "import_character_json",
        {
            "character_json": char_payload,
            "name": name or character_name,
        },
    )


@mcp.tool()
def pob_export_build(
    include_xml: bool = False,
    save_path: str | None = None,
) -> dict[str, Any]:
    """Export the active PoE2 build as a PoB share code (and optionally XML or saved .xml file)."""
    res = _get_engine().call("export_build_xml")
    xml = res["xml"]
    code = encode_pob_code(xml)
    out: dict[str, Any] = {
        "build_name": res.get("build_name"),
        "pob_code": code,
        "xml_length": len(xml),
    }
    if save_path:
        p = Path(save_path).expanduser().resolve()
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(xml, encoding="utf-8")
        out["saved_to"] = str(p)
    if include_xml:
        out["xml"] = xml
    return out


@mcp.tool()
def pob_library_list() -> dict[str, Any]:
    """List all PoE2 builds saved in the local PoE2 PoB Studio library (~/.config/pob-poe2-mcp/library/)."""
    lib = Library()
    builds = lib.list()
    return {"count": len(builds), "builds": builds}


@mcp.tool()
def pob_library_load(build_id: str) -> dict[str, Any]:
    """Load a saved build from the PoE2 PoB Studio library by its UUID `build_id`."""
    lib = Library()
    info, xml = lib.get(build_id)
    res = _get_engine().call("load_build_xml", {"xml": xml, "name": info["name"]})
    return {"loaded_library_build": info, "engine": res}


@mcp.tool()
def pob_library_save(
    name: str,
    notes: str = "",
    build_id: str | None = None,
) -> dict[str, Any]:
    """Save the active PoE2 build into the local PoE2 PoB Studio library (visible in the desktop/web Builds drawer)."""
    lib = Library()
    eng = _get_engine()
    saved = lib.save({"name": name, "notes": notes}, key=build_id, capture=lambda: capture_build(eng))
    return {"saved": saved}


@mcp.tool()
def pob_compare_builds(
    library_id: str | None = None,
    pob_code: str | None = None,
    url: str | None = None,
    xml_text: str | None = None,
) -> dict[str, Any]:
    """Compare the active build against a library_id, PoB code, build URL, or XML without altering active state. Deltas are current minus target."""
    if library_id:
        info, xml = Library().get(library_id)
        target_name = info["name"]
    else:
        xml, info = resolve({"pob_code": pob_code, "url": url, "xml": xml_text})
        target_name = info["name"]
    return compare(_get_engine(), xml, target_name)


@mcp.tool()
def pob_get_farming_strats(refresh: bool = False, include_trade2: bool = False) -> dict[str, Any]:
    """Get PoE2 farming strategies with live poe.ninja/Trade2 currency profit estimates and PoB Build-Fit grades (S/A/B/C) for the active build."""
    tracker = _get_farming()
    if refresh:
        tracker.refresh_now(include_trade2=include_trade2)
    eng = _get_engine()
    stats = items = None
    try:
        stats = eng.call("get_stats")
        items = eng.call("get_items", {"include_unequipped": False})
    except Exception:
        pass
    return tracker.get_snapshot(stats=stats, items_data=items)


@mcp.tool()
def pob_set_character(
    name: str | None = None,
    class_name: str | None = None,
    ascendancy_name: str | None = None,
    secondary_ascendancy_name: str | None = None,
    level: int | None = None,
    main_socket_group: int | None = None,
    main_active_skill: int | None = None,
    active_weapon_set: int | None = None,
) -> dict[str, Any]:
    """Update character metadata: class, ascendancy, level (1-100), main skill group, or weapon set."""
    params: dict[str, Any] = {}
    for k, v in {
        "name": name,
        "class_name": class_name,
        "ascendancy_name": ascendancy_name,
        "secondary_ascendancy_name": secondary_ascendancy_name,
        "level": level,
        "main_socket_group": main_socket_group,
        "main_active_skill": main_active_skill,
        "active_weapon_set": active_weapon_set,
    }.items():
        if v is not None:
            params[k] = v
    return _get_engine().call("set_character", params)


@mcp.tool()
def pob_get_stats(include_all_raw: bool = False) -> dict[str, Any]:
    """Get calculated stats for the active build (DPS, EHP, max hits, Life/ES/Mana/Spirit, resists, warnings)."""
    return _get_engine().call("get_stats", {"include_all_raw": include_all_raw})


@mcp.tool()
def pob_get_stat_breakdown(stat: str) -> dict[str, Any]:
    """Inspect PoB's calculation breakdown and modifier sources for a specific stat."""
    return _get_engine().call("get_stat_breakdown", {"stat": stat})


@mcp.tool()
def pob_get_tree(include_all_ids: bool = False) -> dict[str, Any]:
    """Get the active passive tree: class, ascendancy, points used, keystones, notables, ascendancy nodes, and jewels."""
    return _get_engine().call("get_tree", {"include_all_ids": include_all_ids})


@mcp.tool()
def pob_search_nodes(
    query: str = "",
    node_type: str | None = None,
    ascendancy: str | None = None,
    only_unallocated: bool = False,
    only_allocated: bool = False,
    max_distance: int | None = None,
    limit: int = 25,
) -> dict[str, Any]:
    """Search PoE2 passive tree nodes by name or stat text, sorted by shortest path distance."""
    return _get_engine().call(
        "search_nodes",
        {
            "query": query,
            "node_type": node_type,
            "ascendancy": ascendancy,
            "only_unallocated": only_unallocated,
            "only_allocated": only_allocated,
            "max_distance": max_distance,
            "limit": limit,
        },
    )


@mcp.tool()
def pob_modify_tree(
    allocate: list[int | str] | None = None,
    deallocate: list[int | str] | None = None,
    reset: bool = False,
    default_attribute: str | None = None,
    attribute_overrides: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Allocate or deallocate passive tree nodes by node ID or exact name."""
    return _get_engine().call(
        "modify_tree",
        {
            "allocate": allocate,
            "deallocate": deallocate,
            "reset": reset,
            "default_attribute": default_attribute,
            "attribute_overrides": attribute_overrides,
        },
    )


@mcp.tool()
def pob_evaluate_nodes(
    nodes: list[int | str] | None = None,
    stat: str | None = None,
    max_distance: int = 8,
    include_path: bool = True,
    include_keystones: bool = True,
    sort_by: str = "per_point",
    limit: int = 15,
) -> dict[str, Any]:
    """What-if passive node power finder: evaluate DPS/EHP/Life/ES gain without modifying the build."""
    return _get_engine().call(
        "evaluate_nodes",
        {
            "nodes": nodes,
            "stat": stat,
            "max_distance": max_distance,
            "include_path": include_path,
            "include_keystones": include_keystones,
            "sort_by": sort_by,
            "limit": limit,
        },
    )


@mcp.tool()
def pob_get_items(include_unequipped: bool = True) -> dict[str, Any]:
    """List all equipped items and unequipped items in the build."""
    return _get_engine().call("get_items", {"include_unequipped": include_unequipped})


@mcp.tool()
def pob_add_item(
    raw_text: str | None = None,
    unique_name: str | None = None,
    slot_name: str | None = None,
    jewel_node_id: int | None = None,
    equip: bool = True,
    active: bool | None = None,
) -> dict[str, Any]:
    """Add an item from PoE2 item text or a PoB unique name, and optionally equip it."""
    return _get_engine().call(
        "add_item",
        {
            "raw_text": raw_text,
            "unique_name": unique_name,
            "slot_name": slot_name,
            "jewel_node_id": jewel_node_id,
            "equip": equip,
            "active": active,
        },
    )


@mcp.tool()
def pob_equip_item(
    slot_name: str | None = None,
    item_id: int | None = None,
    active: bool | None = None,
    delete: bool = False,
) -> dict[str, Any]:
    """Equip an existing item_id into slot_name (0 to unequip), toggle flask/charm active state, or delete an item."""
    return _get_engine().call(
        "equip_item",
        {
            "slot_name": slot_name,
            "item_id": item_id,
            "active": active,
            "delete": delete,
        },
    )


@mcp.tool()
def pob_compare_item(
    raw_text: str | None = None,
    unique_name: str | None = None,
    slot_name: str | None = None,
    stat: str | None = None,
    search: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Compare one item, or supply search with league, base, slot, budget in Ex and
    optional metric, min_ehp, min_res, group and minimum to rank Trade2 upgrades."""
    if search is not None:
        from .upgrades import find_upgrades
        return find_upgrades(_get_engine(), **search)
    return _get_engine().call(
        "compare_item",
        {
            "raw_text": raw_text,
            "unique_name": unique_name,
            "slot_name": slot_name,
            "stat": stat,
        },
    )


@mcp.tool()
def pob_get_skills() -> dict[str, Any]:
    """List all skill socket groups and gems."""
    return _get_engine().call("get_skills")


@mcp.tool()
def pob_modify_skill_group(
    action: str = "create",
    group_index: int | None = None,
    label: str | None = None,
    gems: list[str | dict[str, Any]] | None = None,
    add_gems: list[str | dict[str, Any]] | None = None,
    remove_gems: list[str] | None = None,
    enabled: bool | None = None,
    include_in_full_dps: bool | None = None,
    slot: str | None = None,
    main_active_skill: int | None = None,
    set_as_main: bool = False,
) -> dict[str, Any]:
    """Create, update, or delete a skill socket group and its active/support gems."""
    return _get_engine().call(
        "modify_skill_group",
        {
            "action": action,
            "group_index": group_index,
            "label": label,
            "gems": gems,
            "add_gems": add_gems,
            "remove_gems": remove_gems,
            "enabled": enabled,
            "include_in_full_dps": include_in_full_dps,
            "slot": slot,
            "main_active_skill": main_active_skill,
            "set_as_main": set_as_main,
        },
    )


@mcp.tool()
def pob_rank_supports(
    group_index: int | None = None,
    stat: str | None = None,
    quality: int = 0,
    limit: int = 15,
) -> dict[str, Any]:
    """Test all compatible PoE2 support gems against a skill group and rank the top DPS/stat upgrades."""
    return _get_engine().call(
        "rank_supports",
        {
            "group_index": group_index,
            "stat": stat,
            "quality": quality,
            "limit": limit,
        },
    )


@mcp.tool()
def pob_get_config(search: str = "", limit: int = 30) -> dict[str, Any]:
    """Get active configuration options, custom modifiers, and optionally search available PoB config variables."""
    return _get_engine().call("get_config", {"search": search, "limit": limit})


@mcp.tool()
def pob_set_config(
    inputs: dict[str, Any] | None = None,
    custom_mods: str | None = None,
    append_custom_mods: bool = False,
) -> dict[str, Any]:
    """Set PoB configuration variables and/or custom modifiers."""
    return _get_engine().call(
        "set_config",
        {
            "inputs": inputs,
            "custom_mods": custom_mods,
            "append_custom_mods": append_custom_mods,
        },
    )


@mcp.tool()
def pob_search_data(
    category: str = "gems",
    query: str = "",
    gem_type: str | None = None,
    limit: int = 20,
) -> dict[str, Any]:
    """Search PoB-PoE2's live game database (gems, uniques, bases, or classes)."""
    return _get_engine().call(
        "search_data",
        {
            "category": category,
            "query": query,
            "gem_type": gem_type,
            "limit": limit,
        },
    )


@mcp.tool()
def pob_run_lua(code: str, recalc: bool = False) -> dict[str, Any]:
    """Advanced: execute a Lua expression or snippet inside the live headless PoB-PoE2 session."""
    return _get_engine().call("run_lua", {"code": code, "recalc": recalc})


def main() -> None:
    mcp.run(transport="stdio")


if __name__ == "__main__":
    main()
