"""Evaluate incremental resale value using explicit trade and outcome assumptions."""
import math
import re

from .craft import catalogue, pool, signature


def number(value, label):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 <= value <= 1e12:
        raise ValueError(f"{label} must be a non-negative, finite number.")
    return value


def inspect_drop(text):
    if not text.strip() or len(text) > 16000:
        raise ValueError("Paste one dropped item with its rarity, base and item level.")
    lines = [re.sub(r"\{[^}]*\}", "", line).strip() for line in text.splitlines()]
    names = {name.casefold(): name for name in catalogue()[0]}
    rarity = re.search(r"(?im)^rarity:\s*(\w+)", text)
    level = re.search(r"(?im)^item level:\s*(\d+)", text)
    if not rarity or not level:
        raise ValueError("Include Rarity and Item Level in the item text.")
    rarity = rarity[1].lower()
    base = next((names[line.casefold()] for line in lines if line.casefold() in names), None)
    if not base and rarity == "magic":
        title = text[re.search(r"(?im)^rarity:.*", text).end():].strip().splitlines()
        if title:
            base = max((name for name in names.values() if name in title[0]), key=len, default=None)
    if not base:
        raise ValueError("Include the exact PoB base type on its own line.")
    mods = pool(base, int(level[1]))
    groups = {}
    unknown = []
    locked = rarity not in ("normal", "magic", "rare") or any(
        line.lower() in ("corrupted", "mirrored", "unidentified", "sanctified") for line in lines)
    for line in text[level.end():].splitlines():
        line = re.sub(r"\{[^}]*\}", "", line).strip()
        if not line or not signature(line) or ":" in line or line.endswith(("(implicit)", "(rune)", "(enchant)")):
            continue
        matches = {(m["group"], m["side"]) for m in mods
                   if any(signature(part) == signature(line) for part in m["text"].split(" / "))}
        if len(matches) != 1:
            unknown.append(line)
            continue
        group, side = matches.pop()
        groups[group] = side
    counts = {side: list(groups.values()).count(side) for side in ("Prefix", "Suffix")}
    actions = []
    if not locked and not unknown:
        if rarity == "normal" and not groups:
            actions = ["Transmute"]
        elif rarity == "magic" and max(counts.values()) <= 1:
            actions = (["Augment"] if len(groups) < 2 else []) + ["Regal"]
        elif rarity == "rare" and len(groups) < 6 and max(counts.values()) <= 3:
            actions = ["Exalt"]
    candidates = {}
    for action in actions:
        limit = 1 if action in ("Transmute", "Augment") else 3
        candidates[action] = sorted({m["group"] for m in mods
                                     if m["group"] not in groups and counts[m["side"]] < limit})
    return dict(base=base, level=int(level[1]), rarity=rarity, counts=counts, unmatched=unknown,
                locked=locked, candidates=candidates, existing=list(groups))


def appraise(item_text, sell_ex=None, routes=None, budget=None):
    item = inspect_drop(item_text)
    if budget is not None:
        number(budget, "Budget")
    if sell_ex is not None:
        number(sell_ex, "Current sale price")
    ranked = []
    excluded = []
    for route in routes or []:
        action = route["action"]
        target = route["target"]
        if target not in item["candidates"].get(action, []):
            raise ValueError(f"Check the affixes. {action} targeting {target} is unavailable.")
        cost, chance, hit, miss = [number(route.get(k), k) for k in ("cost", "chance", "hit", "miss")]
        if chance > 100 or hit < miss:
            raise ValueError("Use a percentage from 0 to 100 and a hit value at least as high as a miss.")
        if budget is not None and cost > budget:
            excluded.append(route)
            continue
        net = miss + (hit - miss) * chance / 100 - cost
        required = None
        if sell_ex is not None and hit > miss:
            required = round(100 * (sell_ex + cost - miss) / (hit - miss), 3)
        ranked.append(dict(**{"action": action, "target": target}, net=round(net, 5),
                           gain=None if sell_ex is None else round(net-sell_ex, 5),
                           miss_net=round(miss-cost, 5), break_even_pct=required))
    ranked.sort(key=lambda r: r["net"], reverse=True)
    decision = "Supply current trade comparisons and outcome estimates"
    if not item["candidates"]:
        decision = "Review unmatched modifiers or item restrictions before crafting"
    elif sell_ex is not None and ranked:
        best = ranked[0]
        decision = (f'{best["action"]} targeting {best["target"]}' if best["gain"] > 0
                    else "Sell as-is")
    elif excluded and not ranked:
        decision = "Hold or sell as-is. All quoted upgrades exceed budget"
    return dict(item=item, decision=decision, sell_ex=sell_ex, ranked=ranked, excluded=excluded,
                note="One currency use per scenario. Compare only supplied routes. Verify affix groups, "
                     "league prices and probabilities. Miss value must average all other outcomes in Ex.")
