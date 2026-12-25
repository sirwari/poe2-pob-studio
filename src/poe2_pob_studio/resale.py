"""Conditional resale estimates for ordinary PoE2 affix additions."""
from collections import defaultdict
from functools import lru_cache
import json
import re
from statistics import median
import threading
import time
from urllib.parse import quote

from .appraisal import inspect_drop, number
from .craft import COSTS, pool, signature
from .poe_auth import _http_request, get_valid_access_token, PoEAuthError

_trade_lock = threading.Lock()
_cache = {}
_next_request = 0.0


def trade_request(url, token, payload=None):
    global _next_request
    delay = _next_request - time.monotonic()
    if delay > 5:
        raise ValueError("Trade2 is cooling down. Retry in a minute.")
    if delay > 0:
        time.sleep(delay)
    try:
        _, body = _http_request(url, method="POST" if payload else "GET",
                                data=json.dumps(payload).encode() if payload else None,
                                headers={"Authorization": "Bearer " + token,
                                         "Content-Type": "application/json"}, timeout=12)
        return json.loads(body)
    except PoEAuthError as exc:
        if "429" in str(exc):
            _next_request = time.monotonic() + 60
        raise ValueError("Trade2 failed. Check league, account access and rate limits.") from exc
    finally:
        _next_request = max(_next_request, time.monotonic() + 1.5)


@lru_cache(maxsize=32)
def exchange_rates(league, window):
    url = ("https://poe.ninja/poe2/api/economy/exchange/current/overview?league="
           + quote(league, safe="") + "&type=Currency")
    try:
        _, body = _http_request(url, timeout=6)
        payload = json.loads(body)
        values = {row["id"]: float(row.get("primaryValue") or 0)
                  for row in payload["lines"]}
        primary = payload.get("core", {}).get("primary", "divine")
        if isinstance(primary, str):
            values[primary] = 1
        exalt = values.get("exalted", 0)
        if exalt > 0:
            return {key: value / exalt for key, value in values.items() if value > 0}
    except (OSError, KeyError, TypeError, ValueError, PoEAuthError):
        pass
    return {"exalted": 1}


def comparable(league, base, rarity, filters, *, listings=False):
    """Median of lowest available Ex asks, one per seller."""
    path = "/search/poe2/" + quote(league, safe="")
    host = "https://www.pathofexile.com"
    api = host + "/api/trade2"
    rates = exchange_rates(league, int(time.time() // 300))
    query = {
        "type": base, "status": {"option": "securable"},
        "stats": [{"type": "and", "filters": filters}],
        "filters": {
            "type_filters": {"filters": {"rarity": {"option": rarity}}},
            "trade_filters": {"filters": {"sale_type": {"option": "priced"}}},
        },
    }
    if len(rates) == 1:
        query["filters"]["trade_filters"]["filters"] = {"price": {"option": "exalted"}}
    key = league, json.dumps(query, sort_keys=True), listings
    with _trade_lock:
        cached = _cache.get(key)
        if cached and time.time() - cached["timestamp"] < 300:
            return cached
        try:
            token = get_valid_access_token()
        except PoEAuthError as exc:
            raise ValueError("Sign in to PoE2 in Studio for live Trade2 prices.") from exc
        response = trade_request(api + path, token, {"query": query, "sort": {"price": "asc"}})
        qid = quote(response["id"], safe="")
        ids = response.get("result", [])[:10]
        sellers = {}
        offers = []
        if ids:
            url = api + "/fetch/" + ",".join(quote(i, safe="") for i in ids)
            for entry in trade_request(url + "?query=" + qid + "&realm=poe2", token)["result"]:
                listing = (entry or {}).get("listing") or {}
                seller = (listing.get("account") or {}).get("name")
                price = listing.get("price") or {}
                rate = rates.get(price.get("currency"))
                if seller and rate and price.get("amount", 0) > 0:
                    amount = round(price["amount"] * rate, 4)
                    sellers.setdefault(seller, amount)
                    item = entry.get("item") or {}
                    if item and item.get("identified", True):
                        offers.append({"item": item, "ex": amount})
        values = sorted(sellers.values())
        result = dict(ex=median(values) if len(values) >= 3 else None, asks=values,
                      url=host + "/trade2" + path + "/" + qid, timestamp=time.time(), filters=filters)
        if listings:
            result["offers"] = offers
        if values:
            result["range_ex"] = [min(values), max(values)]
            result["confidence"] = ("thin" if len(values) < 3 else
                                    "wide spread" if max(values) > 3 * min(values) else
                                    "limited" if len(values) < 6 else "consistent")
        if len(_cache) >= 128:
            _cache.pop(next(iter(_cache)))
        _cache[key] = result
        return result


def next_actions(rarity, prefix, suffix):
    if rarity == "normal":
        return [("Transmute", "magic", 1)]
    if rarity == "magic":
        return ([("Augment", "magic", 1)] if prefix + suffix < 2 else []) + [("Regal", "rare", 3)]
    return [("Exalt", "rare", 3)] if prefix + suffix < 6 else []


def solve(item, weights, target, hits, prices, budget, depth, values, miss_penalty_pct=0):
    """Enumerate groups, recomputing legal mass after each miss. Stop on hit."""
    sides = {group: side for group, (side, _) in weights.items()}

    @lru_cache(None)
    def visit(rarity, added, remaining, funds):
        counts = item["counts"]
        prefix = counts["Prefix"] + sum(sides[g] == "Prefix" for g in added)
        suffix = counts["Suffix"] + len(added) - prefix
        retention = (1 - miss_penalty_pct / 100) ** len(added)
        sell_now = values[rarity, False] * retention
        best = dict(action="Sell", net=sell_now, chance=0, spend=0, outcomes={sell_now: 1.0})
        if not remaining or target in added:
            return best
        for action, after, cap in next_actions(rarity, prefix, suffix):
            cost = prices[action]
            if cost > funds or (after, True) not in values or (after, False) not in values:
                continue
            eligible = {group: weight for group, (side, weight) in weights.items()
                        if group not in added and (prefix if side == "Prefix" else suffix) < cap}
            if target not in eligible:
                continue
            total = sum(eligible.values())
            probability = hits / total
            net = probability * values[after, True] * retention - cost
            chance = probability
            spend = cost
            outcomes = defaultdict(float)
            outcomes[round(values[after, True] * retention - cost, 6)] += probability
            follow = defaultdict(float)
            for group, weight in eligible.items():
                mass = (weight - (hits if group == target else 0)) / total
                if not mass:
                    continue
                child = visit(after, tuple(sorted((*added, group))), remaining-1, round(funds-cost, 8))
                net += mass * child["net"]
                spend += mass * child["spend"]
                chance += mass * child["chance"]
                follow[child["action"]] += mass
                for value, frequency in child["outcomes"].items():
                    outcomes[round(value - cost, 6)] += mass * frequency
            miss = 1 - probability
            if miss > 0:
                follow = {step: mass / miss for step, mass in follow.items()}
            option = dict(action=action, net=net, chance=chance, spend=spend,
                          first_hit=probability, after_miss=follow, outcomes=dict(outcomes))
            if net > best["net"] + 1e-8:
                best = option
        return best

    best = visit(item["rarity"], (), depth, budget)
    baseline = values[item["rarity"], False]
    best["loss_chance"] = sum(p for value, p in best["outcomes"].items() if value < baseline)
    best["worst_net"] = min(best["outcomes"])
    best["best_net"] = max(best["outcomes"])
    return best


def optimize(item_text, league, budget=None, targets=None, depth=3, prices=None, observations=None, miss_penalty_pct=0):
    if number(miss_penalty_pct, "Miss penalty") > 100:
        raise ValueError("Miss penalty must be between 0 and 100 percent.")
    if not isinstance(depth, int) or not 1 <= depth <= 3 or not 0 < len(league.strip()) <= 80:
        raise ValueError("Enter your league and choose one to three steps.")
    costs = {**COSTS, **(prices or {})}
    for key, cost in costs.items():
        number(cost, key)
    funds = number(budget, "Budget") if budget is not None else depth * max(costs.values())
    item = inspect_drop(item_text)
    if not item["candidates"]:
        raise ValueError("Check locked, full or ambiguous affixes. " + ", ".join(item["unmatched"]))
    mods = pool(item["base"], item["level"])
    groups = defaultdict(list)
    filters = []
    for mod in mods:
        groups[mod["group"]].append(mod)
    if item["rarity"] != "normal" and not item["existing"]:
        raise ValueError("Include the explicit modifiers after the Item Level line.")
    for group in item["existing"]:
        mod = groups.pop(group)[0]
        if not mod["trade_id"] or " / " in mod["text"]:
            raise ValueError("Cannot price a hybrid modifier reliably: " + group)
        lines = [line for line in item_text.splitlines() if signature(line) == signature(mod["text"])]
        value = re.search(r"\d+", lines[0]) if len(lines) == 1 else None
        if not value:
            raise ValueError("Need an unambiguous numeric roll for " + group)
        filters.append({"id": mod["trade_id"], "value": {"min": int(value[0])}})
    preferred = ["IncreasedLife", "MovementVelocity", "AttackSpeed", "ChaosResistance",
                 "ColdResistance", "FireResistance", "LightningResistance"]
    available = set().union(*item["candidates"].values())
    options = {}
    weights = {}
    tier_ids = []
    for group, tiers in groups.items():
        if len({m["side"] for m in tiers}) > 1:
            raise ValueError("Ambiguous modifier side for " + group)
        mass = 0
        for mod in tiers:
            key = group + "|" + mod["text"]
            tier_ids.append(key)
            count = 1 if observations is None else observations.get(key)
            if type(count) is not int or not 0 < count <= 100000000:
                raise ValueError("Provide positive observation counts for every tier including " + key)
            mass += count
        weights[group] = (tiers[0]["side"], mass)
        top = max(tiers, key=lambda m: m["level"])
        low = re.search(r"\d+", top["text"])
        if group in available and top["trade_id"] and low and " / " not in top["text"]:
            options[group] = (top, int(low[0]))
    selected = targets or [g for g in preferred if g in options][:3] or list(options)[:3]
    if not 1 <= len(selected) <= 3 or any(g not in options for g in selected):
        raise ValueError("Choose up to three eligible single-stat targets: " + ", ".join(options))
    rarity = item["rarity"]
    reachable = {rarity}
    if rarity == "normal":
        reachable.add("magic")
    if rarity == "magic" or (rarity == "normal" and depth >= 2):
        reachable.add("rare")
    samples = {}
    results = []
    warning = ""
    for group in selected:
        top, low = options[group]
        key = group + "|" + top["text"]
        hits = observations[key] if observations else 1
        values = {}
        try:
            if warning:
                raise ValueError(warning)
            for kind in sorted(reachable, key=lambda r: (r != rarity, r)):
                for hit in (False, True):
                    if hit and (kind == "normal" or (kind == "magic" and sum(item["counts"].values()) == 2)):
                        continue
                    label = kind + (" + " + group if hit else " baseline")
                    if label not in samples:
                        extra = [{"id": top["trade_id"], "value": {"min": low}}] if hit else []
                        samples[label] = comparable(league, item["base"], kind, filters + extra)
                    if samples[label]["ex"] is not None:
                        values[kind, hit] = samples[label]["ex"]
        except ValueError as exc:
            warning = str(exc)
        except (KeyError, TypeError, OSError):
            warning = "Trade2 response unavailable or incomplete."
        route = None
        if (rarity, False) in values:
            route = solve(item, weights, group, hits, costs, funds, depth, values, miss_penalty_pct)
        odds = {}
        for action, _, cap in next_actions(rarity, item["counts"]["Prefix"], item["counts"]["Suffix"]):
            legal = {g:w for g,(side,w) in weights.items() if item["counts"][side] < cap}
            odds[action] = hits / sum(legal.values()) if group in legal else 0
        results.append(dict(target=group, tier=top["text"], first_odds=odds, route=route))
    sell = samples.get(rarity + " baseline", {}).get("ex")
    ranked = sorted(results, key=lambda r: (r["route"] or {}).get("net", 0), reverse=True)
    best = ranked[0]["route"]
    incomplete = warning or any(s["ex"] is None or s.get("confidence") == "wide spread" for s in samples.values())
    decision = "Insufficient trade evidence"
    if best and best["action"] != "Sell" and not incomplete:
        decision = best["action"] + " targeting " + ranked[0]["target"]
    elif best and not incomplete:
        decision = "Sell as-is"
    return dict(item=item, league=league, costs=costs, sell_ex=sell, decision=decision, ranked=ranked,
                quotes=samples, warning=warning, partial=bool(incomplete), tier_ids=tier_ids,
                odds="Observed tier frequencies" if observations else "Equal eligible tiers - estimated",
                note="Median of up to ten low asks converted to Ex using available poe.ninja rates, minimum three sellers. Misses use same-rarity baseline. "
                     f"Each missed roll reduces subsequent prices by {miss_penalty_pct}% in this model. "
                     "Stop on top-tier hit. Recheck after each miss. Only ordinary affix additions modeled.")
