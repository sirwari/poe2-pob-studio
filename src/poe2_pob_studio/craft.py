"""Read the installed PoB data without executing Lua."""
import math
import re
from functools import lru_cache

from .config import resolve_pob_dir

COSTS = {"Base": 0, "Transmute": .1, "Augment": .1, "Regal": .5, "Exalt": 1}


@lru_cache(maxsize=1)
def catalogue():
    data = resolve_pob_dir() / "src/Data"
    bases = {}
    for path in sorted((data / "Bases").glob("*.lua")):
        if path.stem in {"coin", "flask", "jewel", "fishing", "incursionlimb"}:
            continue
        for block in path.read_text(encoding="utf8").split("itemBases[")[1:]:
            name = re.search(r'name = "([^"]+)"', block)
            tags = re.search(r'tags = \{([^}]*)', block)
            if name and tags and "not_for_sale" not in tags[1]:
                bases[name[1]] = set(re.findall(r'(\w+) = true', tags[1]))
    mods = []
    pattern = re.compile(
        r'\["([^"]+)"\] = \{ type = "(Prefix|Suffix)", affix = "[^"]*", (.*?)statOrder.*?level = (\d+), '
        r'group = "([^"]+)", weightKey = \{([^}]*)\}, weightVal = \{([^}]*)')
    for match in pattern.finditer((data / "ModItem.lua").read_text(encoding="utf8")):
        mod_id, side, raw, level, group, keys, values = match.groups()
        lines = re.findall(r'"([^"]+)"', raw)
        if lines:
            weights = list(zip(re.findall(r'"([^"]+)"', keys), map(int, re.findall(r'\d+', values))))
            end = match.string.find("\n", match.end())
            hashes = re.findall(r"\[(\d+)\] =", match.string[match.end():end])
            trade_id = "explicit.stat_" + hashes[0] if len(hashes) == 1 else None
            mods.append((dict(mod_id=mod_id, trade_id=trade_id, side=side, text=" / ".join(lines), level=int(level), group=group), weights))
    return bases, mods


def pool(base, level):
    bases, mods = catalogue()
    if base not in bases or not 1 <= level <= 100:
        raise ValueError("Choose a listed base and an item level from 1 to 100.")
    return [mod for mod, weights in mods if mod["level"] <= level and
            next((w for tag, w in weights if tag in bases[base]), 0)]


@lru_cache(maxsize=1)
def essence_tables():
    data = resolve_pob_dir() / "src/Data"
    kinds = {}
    for file in (data / "Bases").glob("*.lua"):
        for block in file.read_text(encoding="utf8").split("itemBases[")[1:]:
            name = re.search(r'name = "([^"]+)"', block)
            kind = re.search(r'type = "([^"]+)"', block)
            if name and kind:
                kinds[name[1]] = kind[1]
    index = {mod["mod_id"]: mod for mod, _ in catalogue()[1]}
    result = {}
    for line in (data / "Essence.lua").read_text(encoding="utf8").splitlines():
        match = re.search(r'name = "([^"]+)".*?tierLevel = (\d+), mods = (.*)', line)
        if not match:
            continue
        for kind, key in re.findall(r'\["([^"]+)"\] = "([^"]+)"', match[3]):
            if key in index:
                result.setdefault(kind, []).append(dict(name=match[1], level=int(match[2]), mod=index[key]))
    return kinds, result


def essences(base, level):
    kinds, tables = essence_tables()
    return [entry for entry in tables.get(kinds.get(base), []) if entry["level"] <= level]


def signature(line):
    return re.sub(r'[^a-z]', '', line.lower())


def plan(item_text, base="", level=None, budget=None, prices=None):
    if len(item_text) > 16000:
        raise ValueError("Paste a single item.")
    if re.search(r'(?im)^(?:rarity:\s*unique|corrupted|mirrored)\s*$', item_text):
        raise ValueError("Use a clean base and list the desired ordinary affixes separately.")
    bases, _ = catalogue()
    lines = [re.sub(r'\{[^}]*\}', '', s).strip() for s in item_text.splitlines()]
    names = {name.lower(): name for name in bases}
    base = base or next((names[s.lower()] for s in lines if s.lower() in names), "")
    ilvl = re.search(r'(?i)item level:\s*(\d+)', item_text)
    level = int(level or (ilvl[1] if ilvl else 82))
    mods = pool(base, level)
    costs = {**COSTS, **(prices or {})}
    if any(not math.isfinite(v) or v < 0 for v in [*costs.values(), budget or 0]):
        raise ValueError("Enter finite, non-negative costs and budget.")
    wanted, skipped = [], []
    for line in lines:
        if not signature(line) or ":" in line or line.lower() in names:
            continue
        candidates = [m for m in mods if any(signature(part) == signature(line)
                      for part in m["text"].split(" / "))]
        if not candidates:
            skipped.append(line)
            continue
        value = re.search(r'\d+', line)
        def distance(mod):
            part = next(p for p in mod["text"].split(" / ") if signature(p) == signature(line))
            bounds = re.search(r'(\d+)(?:-(\d+))?', part)
            if not bounds or not value:
                return -mod["level"]
            return max(int(bounds[1])-int(value[0]), int(value[0])-int(bounds[2] or bounds[1]), 0)
        mod = min(candidates, key=distance)
        if any(m["group"] == mod["group"] for m in wanted) or sum(
                m["side"] == mod["side"] for m in wanted) >= 3:
            skipped.append(line)
        else:
            wanted.append(mod)
    if not wanted:
        raise ValueError("No matching affixes. Enter explicit mods one per line and check base and level.")
    # Augment needs the opposite side. Regal can go directly from one magic mod.
    opposite = next((m for m in wanted if m["side"] != wanted[0]["side"]), None)
    actions = ["Transmute"]
    if opposite:
        wanted.insert(1, wanted.pop(wanted.index(opposite)))
        actions.append("Augment")
    if len(wanted) > len(actions):
        actions.append("Regal")
    actions += ["Exalt"] * (len(wanted)-len(actions))
    total = costs["Base"]
    steps, deferred = [], []
    for action, mod in zip(actions, wanted):
        amount = round(total + costs[action], 8)
        if budget is not None and (amount > budget or deferred):
            deferred.append(mod["text"])
            continue
        total = amount
        steps.append(dict(action=action, target=mod, spent=total))
    return dict(base=base, level=level, steps=steps, deferred=deferred, unmatched=skipped,
                minimum=total, prices=costs, budget=budget,
                note="Illustrative Ex prices. Clean normal base. Conditional first-hit minimum only. "
                "Stop on a miss and reprice before retrying. Tiers approximate by first value. "
                "Verify implicit, hybrid and special mods separately. Missing item level defaults to 82.")

