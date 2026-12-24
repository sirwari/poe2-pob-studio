"""Resolve build inputs without loading the engine and compare PoE2 builds."""

import re
import xml.etree.ElementTree as ET
import zlib

from .engine import decode_pob_code
from .history import differences, stat_values
from .poe_auth import MAX_BUILD_BYTES, fetch_build_site_code


def xml_metadata(xml):
    if re.search(r"<!\s*(DOCTYPE|ENTITY)", xml, re.I):
        raise ValueError("Build XML cannot contain DTDs or entities")
    try:
        root = ET.fromstring(xml)
    except ET.ParseError as exc:
        raise ValueError(f"Invalid build XML: {exc}") from exc
    build = root.find("Build")
    if root.tag not in ("PathOfBuilding", "PathOfBuilding2") or build is None:
        raise ValueError("Expected PathOfBuilding XML with a Build element")
    skills = root.find("Skills")
    main = build.get("mainSkill")
    if skills is not None and not main:
        active = skills.get("activeSkillSet", "1")
        groups = skills.findall("Skill")
        for group_set in skills.findall("SkillSet"):
            if group_set.get("id", "1") == active:
                groups = group_set.findall("Skill")
                break
        idx = int(build.get("mainSocketGroup") or 1) - 1
        if 0 <= idx < len(groups):
            gem = groups[idx].find("Gem")
            main = (gem.get("nameSpec") if gem is not None else None) or groups[idx].get("label")
    return {
        "name": build.get("name") or build.get("buildName") or root.get("name") or "Imported Build",
        "class_name": build.get("className"),
        "ascendancy_name": build.get("ascendClassName") or build.get("ascendancyName"),
        "level": int(build.get("level") or 1),
        "main_skill": main,
    }


def resolve(body):
    value = body.get("input") or body.get("url") or body.get("pob_code") or body.get("xml")
    if not isinstance(value, str) or not value.strip():
        raise ValueError("Paste build XML, a PoB code or a supported build URL")
    value = value.strip().lstrip("\ufeff")
    is_url = not value.startswith("<") and ("://" in value or "." in value.split("/", 1)[0])
    if is_url:
        value = fetch_build_site_code(value)
    is_xml = value.startswith("<")
    try:
        xml = value if is_xml else decode_pob_code(value, max_bytes=MAX_BUILD_BYTES)
    except (ValueError, zlib.error) as exc:
        source = " returned by build URL" if is_url else ""
        raise ValueError(f"Invalid PoB code{source}: {exc}") from exc
    info = xml_metadata(xml)
    info["format"] = "url" if is_url else ("xml" if is_xml else "pob_code")
    if body.get("name"):
        if not isinstance(body["name"], str):
            raise ValueError("Build name must be text")
        info["name"] = body["name"]
    return xml, info


def capture_build(engine):
    xml = engine.call("export_build_xml")["xml"]
    summary = engine.call("get_stats")["summary"]
    info = xml_metadata(xml)
    fields = ("class_name", "ascendancy_name", "main_skill", "level", "passive_points_used")
    return xml, {k: summary.get(k, info.get(k)) for k in fields}


def _details(engine):
    stats = engine.call("get_stats")
    nodes = {n["id"]: n.get("dn") or n.get("name") or f"#{n['id']}"
             for n in engine.call("get_tree_graph")["nodes"] if n.get("alloc")}
    gear = {}
    for item in engine.call("get_items", {"include_unequipped": False})["equipped"]:
        # IDs are local to the build. Include modifiers even if two items share a name.
        gear[item["slot"]] = {k: v for k, v in item.items() if k not in ("id", "slot")}
    groups = engine.call("get_skills")["socket_groups"]
    return stats["summary"], stat_values(stats), nodes, gear, groups


def _describe_group(group):
    if not group:
        return "Absent"
    gems = [f"{g.get('name') or g.get('skill_id') or '?'} {g.get('level', '')} ({g.get('quality', 0)}%)"
            + (" disabled" if g.get("enabled") is False else "")
            + (f" ×{g['count']}" if g.get("count", 1) > 1 else "")
            for g in group.get("gems", [])]
    tags = [group.get("label"), group.get("slot"), "main" if group.get("is_main") else "",
            "disabled" if group.get("enabled") is False else "",
            "full DPS" if group.get("include_in_full_dps") else "",
            f"active #{group['main_active_skill']}" if group.get("main_active_skill") else ""]
    return " · ".join(filter(None, tags + gems)) or "Empty group"


def _skill_diff(current, target):
    changes = []
    for i in range(max(len(current), len(target))):
        a = current[i] if i < len(current) else {}
        b = target[i] if i < len(target) else {}
        if a == b:
            continue
        changes.append({"label": a.get("label") or b.get("label") or f"Group {i + 1}",
                        "changes": ["Current: " + _describe_group(a), "Target: " + _describe_group(b)]})
    return changes


def compare(engine, xml, name):
    original = engine.call("export_build_xml")
    summary, current, nodes, gear, groups = _details(engine)
    try:
        engine.call("load_build_xml", {"xml": xml, "name": name})
        other, target, old_nodes, old_gear, old_groups = _details(engine)
    finally:
        engine.call("load_build_xml", {"xml": original["xml"],
                                       "name": original.get("build_name") or summary.get("build_name")})

    def only(left, right):
        return [{"id": k, "name": left[k]} for k in sorted(left.keys() - right.keys())]

    return {
        "target": {"name": name, **{k: other.get(k) for k in
                                     ("class_name", "ascendancy_name", "level", "main_skill")}},
        "current_stats": current, "target_stats": target, "deltas": differences(current, target),
        "tree": {"added": only(nodes, old_nodes), "removed": only(old_nodes, nodes)},
        "items": [{"slot": k, "current": gear.get(k), "target": old_gear.get(k)}
                  for k in sorted(gear.keys() | old_gear.keys()) if gear.get(k) != old_gear.get(k)],
        "skills": _skill_diff(groups, old_groups),
        "restored": True,
    }
