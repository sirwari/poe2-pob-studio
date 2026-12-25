"""Evaluate priced Trade2 offers using the active PoB calculator."""
import re
from urllib.parse import urlsplit

from .appraisal import number
from .craft import catalogue, pool
from .resale import comparable


def artwork(payload):
    icons = {}
    def visit(value):
        if isinstance(value, dict):
            icon = value.get("icon")
            if isinstance(icon, str) and icon.startswith("https://") and urlsplit(icon).hostname in (
                    "web.poecdn.com", "cdn.pathofexile.com"):
                for key in ("name", "baseType", "typeLine"):
                    if value.get(key):
                        icons[value[key]] = icon
            for child in value.values():
                visit(child)
        elif isinstance(value, list):
            for entry in value:
                visit(entry)
    visit(payload)
    return icons


def trade_text(item):
    if not item.get("baseType") or not item.get("name"):
        raise ValueError("Incomplete rare item")
    lines = ["Rarity: RARE", item["name"], item["baseType"], "Item Level: " + str(item["ilvl"])]
    for prop in item.get("properties", []):
        if prop.get("name") == "Quality" and prop.get("values"):
            quality = re.search(r"\d+", prop["values"][0][0])
            if quality:
                lines.append("Quality: " + quality[0])
    implicit = item.get("implicitMods", [])
    lines += ["Implicits: " + str(len(implicit)), *implicit]
    for key in ("explicitMods", "fracturedMods", "craftedMods", "desecratedMods", "runeMods", "enchantMods"):
        lines.extend(item.get(key, []))
    if item.get("corrupted"):
        lines.append("Corrupted")
    def description(entry):
        text = entry["description"] if isinstance(entry, dict) else entry
        return re.sub(r"\[(?:[^\]|]+\|)?([^\]]+)\]", r"\1", text)
    return "\n".join(description(line) for line in lines)


def find_upgrades(engine, league, base, slot, budget, metric="dps", min_ehp=0,
                  min_res=0, group="", minimum=0):
    if not league.strip() or base not in catalogue()[0] or not slot:
        raise ValueError("Provide a league, a known base type and an equipment slot.")
    if not -200 <= min_res <= 100:
        raise ValueError("Check minimum resistance")
    for value in (budget, min_ehp, minimum):
        number(value, "Price or stat limit")
    if metric not in ("dps", "total_ehp", "life", "energy_shield"):
        raise ValueError("Select DPS, EHP, life or energy shield.")
    equipped = engine.call("get_items", {"include_unequipped": False})["equipped"]
    old = next((it for it in equipped if it["slot"] == slot), None)
    if not old or old["base_name"] not in catalogue()[0]:
        raise ValueError("Select an equipped slot with a known base.")
    if old["base_name"] != base:
        raise ValueError("Search the equipped base so the slot and defence type match.")
    filters = []
    if group:
        mod = next((m for m in pool(base, 100) if m["group"] == group and m["trade_id"]), None)
        if not mod:
            raise ValueError("Unknown trade filter")
        filters.append({"id": mod["trade_id"], "value": {"min": minimum}})
    market = comparable(league, base, "rare", filters, listings=True)
    results = []
    failed = 0
    icons = {}
    for offer in market["offers"]:
        item = offer["item"]
        if offer["ex"] > budget or item.get("baseType") != base:
            continue
        try:
            raw = trade_text(item)
            comparison = engine.call("compare_item", {"raw_text": raw, "slot_name": slot})["comparison"]
        except (RuntimeError, ValueError, KeyError):
            failed += 1
            continue
        if comparison["total_ehp"]["new"] < min_ehp or any(
                comparison[key]["new"] < min_res for key in ("fire_res", "cold_res", "lightning_res")):
            continue
        gain = comparison[metric]["delta"]
        icons.update(artwork(item))
        if gain > 0:
            results.append(dict(name=item["name"], raw=raw, ex=offer["ex"], gain=gain, comparison=comparison))
    return dict(results=sorted(results, key=lambda x:(-x["gain"], x["ex"])),
                inspected=len(market["offers"]), failed=failed, url=market["url"], icons=icons)

