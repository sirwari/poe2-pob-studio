"""Live PoE2 Farming Strategy value tracker: 15-min poe.ninja bulk economy + 60-min cached Trade2 rolled tablets + PoB Build-Fit."""

from __future__ import annotations

import json
import re
import statistics
import threading
import time
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

from .poe_auth import PoEAuthError, _http_request, get_valid_access_token

DATA_PATH = Path(__file__).resolve().parent / "data" / "farming_strats.json"
CACHE_DIR = Path.home() / ".config" / "pob-poe2-mcp"
CACHE_PATH = CACHE_DIR / "farming_cache.json"

NINJA_TTL_SECONDS = 15 * 60      # 15 minutes
TRADE2_TTL_SECONDS = 60 * 60     # 60 minutes
NINJA_CATEGORIES = (
    "Currency",
    "Fragments",
    "Forgemarks",
    "Ritual",
    "Delirium",
    "Breach",
    "Essences",
    "Expedition",
    "Idols",
    "Verisium",
)

USER_AGENT = "poe2-pob-studio/1.0 (+https://github.com/sirwari/poe2-pob-studio)"


def _load_catalog() -> dict[str, Any]:
    return json.loads(DATA_PATH.read_text(encoding="utf-8"))


def _read_cache() -> dict[str, Any]:
    try:
        if CACHE_PATH.exists():
            data = json.loads(CACHE_PATH.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
    except Exception:
        pass
    return {"ninja": {}, "trade2": {}}


def _write_cache(cache: dict[str, Any]) -> None:
    try:
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        CACHE_PATH.write_text(json.dumps(cache, indent=2), encoding="utf-8")
    except Exception:
        pass


def _extract_gear_iir(items_data: dict[str, Any] | None) -> int:
    """Estimate total % Increased Rarity of Items found on equipped gear."""
    if not items_data:
        return 0
    total = 0
    for it in items_data.get("equipped") or []:
        raw = it.get("raw") or ""
        for m in re.finditer(r"(\d+)(?:\(\d+-\d+\))?%\s+increased Rarity of Items found", raw, re.IGNORECASE):
            total += int(m.group(1))
    return total


def _convert_to_divine(amount: float, currency: str, div_to_ex: float, div_to_chaos: float) -> float:
    cur = (currency or "").lower().strip()
    if cur in ("divine", "div"):
        return amount
    if cur in ("exalted", "exalt", "ex"):
        return amount / max(1.0, div_to_ex)
    if cur in ("chaos", "c"):
        return amount / max(1.0, div_to_chaos)
    if cur in ("mirror", "mir"):
        return amount * 1500.0
    return amount / max(1.0, div_to_ex)


class FarmingTracker:
    """Manages periodic live pricing (poe.ninja + cached Trade2) and PoB-aware farming strategy ranking."""

    def __init__(self, league: str | None = None) -> None:
        self._lock = threading.RLock()
        self._catalog = _load_catalog()
        self.league = league or self._catalog.get("league_default", "Conquerors of Wraeclast")
        self._cache = _read_cache()
        self._ninja_refreshing = False
        self._trade2_refreshing = False
        self._last_ninja_error: str | None = None
        self._last_trade2_error: str | None = None
        self._trade2_progress: str = ""
        self._bg_started = False
        self._stop_event = threading.Event()

    def reload_catalog(self) -> None:
        with self._lock:
            self._catalog = _load_catalog()

    def _ninja_data(self) -> dict[str, Any]:
        node = (self._cache.get("ninja") or {}).get(self.league)
        return node if isinstance(node, dict) else {}

    def _trade2_data(self) -> dict[str, Any]:
        node = (self._cache.get("trade2") or {}).get(self.league)
        return node if isinstance(node, dict) else {}

    def _is_ninja_stale(self) -> bool:
        ts = float(self._ninja_data().get("updated_at") or 0)
        return (time.time() - ts) >= NINJA_TTL_SECONDS

    def _is_trade2_stale(self) -> bool:
        ts = float(self._trade2_data().get("updated_at") or 0)
        return (time.time() - ts) >= TRADE2_TTL_SECONDS

    def start_background_loop(self) -> None:
        with self._lock:
            if self._bg_started:
                return
            self._bg_started = True
        t = threading.Thread(target=self._loop, name="farming-price-poller", daemon=True)
        t.start()

    def stop(self) -> None:
        self._stop_event.set()

    def _loop(self) -> None:
        # Initial warm-up shortly after startup so server boots instantaneously
        if self._stop_event.wait(1.5):
            return
        while not self._stop_event.is_set():
            try:
                if self._is_ninja_stale():
                    self.refresh_ninja(force=False)
                if self._is_trade2_stale():
                    self.refresh_trade2(force=False)
            except Exception:
                pass
            # Check every 60s whether 15-min ninja or 60-min trade2 TTL elapsed
            if self._stop_event.wait(60.0):
                break

    def trigger_async_refresh(self, include_trade2: bool = False, force: bool = True) -> dict[str, Any]:
        """Start a non-blocking refresh in a background thread."""
        def _run() -> None:
            self.refresh_ninja(force=force)
            if include_trade2:
                self.refresh_trade2(force=force)

        threading.Thread(target=_run, name="farming-manual-refresh", daemon=True).start()
        return {"started": True, "include_trade2": include_trade2}

    def refresh_ninja(self, force: bool = False) -> dict[str, Any]:
        with self._lock:
            if self._ninja_refreshing:
                return {"skipped": "already_refreshing"}
            if not force and not self._is_ninja_stale():
                return {"skipped": "fresh"}
            self._ninja_refreshing = True

        prices: dict[str, dict[str, Any]] = {}
        errors: list[str] = []
        div_to_ex = 100.0
        div_to_chaos = 50.0
        q_league = urllib.parse.quote(self.league)

        try:
            for cat in NINJA_CATEGORIES:
                url = f"https://poe.ninja/poe2/api/economy/exchange/current/overview?league={q_league}&type={cat}"
                req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
                try:
                    with urllib.request.urlopen(req, timeout=12) as resp:
                        payload = json.loads(resp.read().decode("utf-8"))
                except Exception as exc:
                    errors.append(f"{cat}: {exc}")
                    continue

                item_meta: dict[str, dict[str, Any]] = {}
                for it in payload.get("items") or []:
                    if isinstance(it, dict) and it.get("id"):
                        item_meta[str(it["id"])] = it

                for line in payload.get("lines") or []:
                    if not isinstance(line, dict):
                        continue
                    lid = str(line.get("id") or "")
                    meta = item_meta.get(lid) or {}
                    name = str(meta.get("name") or lid)
                    if not name:
                        continue
                    pval = float(line.get("primaryValue") or 0.0)
                    spark = line.get("sparkline") or {}
                    trend = float(spark.get("totalChange") or 0.0)
                    vol = float(line.get("volumePrimaryValue") or 0.0)
                    icon = meta.get("image") or ""
                    if icon and icon.startswith("/"):
                        icon = "https://web.poecdn.com" + icon
                    prices[name] = {
                        "div": pval,
                        "trend_7d": round(trend, 1),
                        "volume_div": round(vol, 1),
                        "category": cat,
                        "icon": icon,
                    }

                if cat == "Currency":
                    ex_val = (prices.get("Exalted Orb") or {}).get("div") or 0.0
                    ch_val = (prices.get("Chaos Orb") or {}).get("div") or 0.0
                    if ex_val > 0:
                        div_to_ex = round(1.0 / ex_val, 2)
                    if ch_val > 0:
                        div_to_chaos = round(1.0 / ch_val, 2)

            if prices:
                # Guarantee Divine Orb itself is 1.0
                prices.setdefault("Divine Orb", {"div": 1.0, "trend_7d": 0.0, "volume_div": 0.0, "category": "Currency", "icon": ""})
                with self._lock:
                    self._cache.setdefault("ninja", {})[self.league] = {
                        "updated_at": time.time(),
                        "prices": prices,
                        "rates": {"div_to_exalt": div_to_ex, "div_to_chaos": div_to_chaos},
                        "count": len(prices),
                    }
                    self._last_ninja_error = "; ".join(errors) if errors else None
                    _write_cache(self._cache)
                return {"ok": True, "count": len(prices), "errors": errors}

            with self._lock:
                self._last_ninja_error = "; ".join(errors) if errors else "No poe.ninja data returned"
            return {"ok": False, "errors": errors}
        finally:
            with self._lock:
                self._ninja_refreshing = False

    def refresh_trade2(self, force: bool = False) -> dict[str, Any]:
        """Politely query official PoE2 Trade2 API for current rolled tablet median prices (60-min TTL)."""
        with self._lock:
            if self._trade2_refreshing:
                return {"skipped": "already_refreshing"}
            if not force and not self._is_trade2_stale():
                return {"skipped": "fresh"}
            self._trade2_refreshing = True
            self._trade2_progress = "Authenticating..."

        try:
            try:
                token = get_valid_access_token()
            except PoEAuthError as exc:
                with self._lock:
                    self._last_trade2_error = f"OAuth required for live Trade2 tablet checks ({exc})"
                    self._trade2_progress = ""
                return {"ok": False, "error": "auth_required"}

            ninja_rates = (self._ninja_data().get("rates") or {})
            div_to_ex = float(ninja_rates.get("div_to_exalt") or 100.0)
            div_to_chaos = float(ninja_rates.get("div_to_chaos") or 50.0)

            q_league = urllib.parse.quote(self.league)
            base_search = f"https://www.pathofexile.com/api/trade2/search/poe2/{q_league}"
            base_web = f"https://www.pathofexile.com/trade2/search/poe2/{q_league}"
            base_fetch = "https://www.pathofexile.com/api/trade2/fetch"
            headers = {"Content-Type": "application/json", "Authorization": f"Bearer {token}"}

            tablet_defs: dict[str, dict[str, Any]] = self._catalog.get("trade2_tablet_queries") or {}
            existing_tablets = dict(self._trade2_data().get("tablets") or {})
            updated_tablets = dict(existing_tablets)
            errors: list[str] = []

            names = list(tablet_defs.keys())
            for idx, tname in enumerate(names):
                if self._stop_event.is_set():
                    break
                spec = tablet_defs[tname]
                with self._lock:
                    self._trade2_progress = f"Checking Trade2 ({idx + 1}/{len(names)}): {tname}"

                q_obj: dict[str, Any] = {
                    "status": {"option": "securable"},
                    "type": spec["type"],
                    "filters": {
                        "trade_filters": {"filters": {"sale_type": {"option": "priced"}}},
                    },
                    "stats": [{"type": "and", "filters": []}],
                }
                if spec.get("name"):
                    q_obj["name"] = spec["name"]
                if spec.get("rarity"):
                    q_obj["filters"]["type_filters"] = {"filters": {"rarity": {"option": spec["rarity"]}}}

                payload = {"query": q_obj, "sort": {"price": "asc"}}
                try:
                    _, body = _http_request(base_search, method="POST", headers=headers, data=json.dumps(payload).encode("utf-8"))
                    res = json.loads(body)
                    qid = res.get("id")
                    total = int(res.get("total") or 0)
                    # Skip the very first listing if many exist (often AFK/price-fixer), sample indices 1..7
                    all_ids = res.get("result") or []
                    sample_ids = all_ids[1:8] if len(all_ids) >= 5 else all_ids[:6]
                    div_prices: list[float] = []
                    if sample_ids and qid:
                        time.sleep(0.9)
                        _, fbody = _http_request(f"{base_fetch}/{','.join(sample_ids)}?query={qid}&realm=poe2", headers=headers)
                        for entry in json.loads(fbody).get("result") or []:
                            pr = (entry.get("listing") or {}).get("price") or {}
                            amt = pr.get("amount")
                            cur = pr.get("currency")
                            if amt is not None and cur:
                                dval = _convert_to_divine(float(amt), str(cur), div_to_ex, div_to_chaos)
                                if dval > 0:
                                    div_prices.append(dval)

                    if div_prices:
                        med = statistics.median(div_prices)
                        floor_v = min(div_prices)
                        updated_tablets[tname] = {
                            "div": round(med, 4),
                            "floor_div": round(floor_v, 4),
                            "total_listings": total,
                            "sample_count": len(div_prices),
                            "trade_url": f"{base_web}/{qid}" if qid else None,
                            "updated_at": time.time(),
                        }
                    else:
                        updated_tablets.setdefault(
                            tname,
                            {
                                "div": float(spec.get("fallback_div") or 0.1),
                                "floor_div": float(spec.get("fallback_div") or 0.1),
                                "total_listings": total,
                                "sample_count": 0,
                                "trade_url": f"{base_web}/{qid}" if qid else None,
                                "updated_at": time.time(),
                                "is_fallback": True,
                            },
                        )
                except Exception as exc:
                    err_s = str(exc)
                    errors.append(f"{tname}: {err_s}")
                    if "429" in err_s:
                        # Respect GGG rate limit immediately — stop this pass and keep partial updates!
                        break

                # Polite spacing between Trade2 queries
                if idx < len(names) - 1:
                    time.sleep(2.4)

            with self._lock:
                self._cache.setdefault("trade2", {})[self.league] = {
                    "updated_at": time.time(),
                    "tablets": updated_tablets,
                }
                self._last_trade2_error = "; ".join(errors) if errors else None
                self._trade2_progress = ""
                _write_cache(self._cache)
            return {"ok": len(errors) == 0, "updated": len(updated_tablets), "errors": errors}
        finally:
            with self._lock:
                self._trade2_refreshing = False
                self._trade2_progress = ""

    def _resolve_price(self, item_name: str, source: str) -> dict[str, Any]:
        ninja_prices = (self._ninja_data().get("prices") or {})
        trade2_tablets = (self._trade2_data().get("tablets") or {})
        tablet_defs = (self._catalog.get("trade2_tablet_queries") or {})

        if source == "trade2":
            t = trade2_tablets.get(item_name)
            if t and t.get("div") is not None:
                return {
                    "div": float(t["div"]),
                    "trend_7d": None,
                    "source": "Trade2 (Fallback)" if t.get("is_fallback") else "Trade2 Live",
                    "trade_url": t.get("trade_url"),
                    "total_listings": t.get("total_listings"),
                    "icon": "",
                }
            fb = float((tablet_defs.get(item_name) or {}).get("fallback_div") or 0.1)
            return {
                "div": fb,
                "trend_7d": None,
                "source": "Estimate (pending Trade2)",
                "trade_url": None,
                "total_listings": None,
                "icon": "",
            }

        n = ninja_prices.get(item_name)
        if n and n.get("div") is not None:
            return {
                "div": float(n["div"]),
                "trend_7d": n.get("trend_7d"),
                "source": "poe.ninja",
                "trade_url": None,
                "volume_div": n.get("volume_div"),
                "icon": n.get("icon") or "",
            }
        return {
            "div": 0.0,
            "trend_7d": None,
            "source": "Missing",
            "trade_url": None,
            "icon": "",
        }

    def _evaluate_build_fit(
        self,
        strat: dict[str, Any],
        stats: dict[str, Any] | None,
        gear_iir: int,
    ) -> dict[str, Any]:
        if not stats:
            return {"score": None, "grade": "—", "notes": ["Load a character to see Build-Fit"]}

        req = strat.get("requirements") or {}
        off = stats.get("offence") or {}
        dfn = stats.get("defence") or {}
        res = stats.get("resistances") or {}

        dps = float(off.get("full_dps") or off.get("combined_dps") or off.get("total_dps") or 0.0)
        ehp = float(dfn.get("total_ehp") or 0.0)
        chaos_res = 75.0 if res.get("chaos_inoculation") else float(res.get("chaos") or 0.0)
        ms = float(dfn.get("movement_speed_mod_pct") or 0.0)

        min_dps = float(req.get("min_dps") or 300000)
        min_ehp = float(req.get("min_ehp") or 30000)
        min_chaos = float(req.get("min_chaos_res") or 10)
        rec_iir = int(req.get("recommended_iir") or 0)

        score = 100
        notes: list[dict[str, str]] = []

        # DPS check
        if dps >= min_dps * 1.35:
            notes.append({"tone": "pos", "text": f"DPS ({dps/1000:,.0f}k) crushes this strat"})
        elif dps >= min_dps:
            notes.append({"tone": "pos", "text": f"DPS ({dps/1000:,.0f}k) meets target"})
        else:
            deficit = min(35, int((1.0 - dps / max(1.0, min_dps)) * 45))
            score -= max(10, deficit)
            notes.append({"tone": "neg", "text": f"DPS ({dps/1000:,.0f}k) below {min_dps/1000:,.0f}k target"})

        # EHP check
        if ehp >= min_ehp * 1.15:
            notes.append({"tone": "pos", "text": f"EHP ({ehp:,.0f}) is very comfortable"})
        elif ehp >= min_ehp:
            notes.append({"tone": "ok", "text": f"EHP ({ehp:,.0f}) meets target"})
        else:
            score -= 22
            notes.append({"tone": "neg", "text": f"EHP ({ehp:,.0f}) under {min_ehp:,.0f} target"})

        # Chaos res check
        if chaos_res < min_chaos:
            gap = min_chaos - chaos_res
            score -= min(22, int(gap * 0.7) + 5)
            notes.append({"tone": "warn", "text": f"Chaos Res {chaos_res:.0f}% (want {min_chaos:.0f}%+)"})

        # Item Rarity check
        if rec_iir > 0:
            if gear_iir >= rec_iir:
                notes.append({"tone": "pos", "text": f"Gear IIR ({gear_iir}%) hits {rec_iir}%+ target"})
            else:
                score -= 18 if rec_iir >= 100 else 10
                notes.append({"tone": "warn", "text": f"Gear IIR {gear_iir}% (Maxroll suggests {rec_iir}%+)"})
        else:
            notes.append({"tone": "pos", "text": "No Item Rarity % needed"})

        # Bonus for movement speed on speed-focused strats
        if req.get("prefers_ms") and ms < 25:
            score -= 4
            notes.append({"tone": "warn", "text": f"Move Speed +{ms:.0f}% (30%+ boots help)"})

        score = max(10, min(100, score))
        grade = "S" if score >= 90 else "A" if score >= 78 else "B" if score >= 62 else "C"
        return {"score": score, "grade": grade, "notes": notes}

    def get_snapshot(
        self,
        stats: dict[str, Any] | None = None,
        items_data: dict[str, Any] | None = None,
        maps_per_hour_override: dict[str, float] | None = None,
    ) -> dict[str, Any]:
        with self._lock:
            ninja = self._ninja_data()
            trade2 = self._trade2_data()
            rates = ninja.get("rates") or {"div_to_exalt": 100.0, "div_to_chaos": 50.0}
            gear_iir = _extract_gear_iir(items_data)

            evaluated = []
            for strat in self._catalog.get("strategies") or []:
                sid = strat["id"]
                mph = float((maps_per_hour_override or {}).get(sid) or strat.get("default_maps_per_hour") or 12)

                in_rows = []
                in_cost = 0.0
                for item in strat.get("inputs") or []:
                    p = self._resolve_price(item["name"], item.get("source", "ninja"))
                    qty = float(item.get("qty_per_map") or 0.0)
                    contrib = qty * p["div"]
                    in_cost += contrib
                    in_rows.append({
                        "name": item["name"],
                        "qty_per_map": qty,
                        "unit_div": round(p["div"], 4),
                        "per_map_div": round(contrib, 4),
                        "trend_7d": p.get("trend_7d"),
                        "source": p["source"],
                        "trade_url": p.get("trade_url"),
                        "icon": p.get("icon") or "",
                        "note": item.get("note") or "",
                    })

                out_rows = []
                gross_out = 0.0
                trend_num = 0.0
                trend_den = 0.0
                for item in strat.get("outputs") or []:
                    p = self._resolve_price(item["name"], item.get("source", "ninja"))
                    qty = float(item.get("qty_per_map") or 0.0)
                    contrib = qty * p["div"]
                    gross_out += contrib
                    if p.get("trend_7d") is not None and contrib > 0:
                        trend_num += contrib * float(p["trend_7d"])
                        trend_den += contrib
                    out_rows.append({
                        "name": item["name"],
                        "qty_per_map": qty,
                        "unit_div": round(p["div"], 4),
                        "per_map_div": round(contrib, 4),
                        "trend_7d": p.get("trend_7d"),
                        "source": p["source"],
                        "trade_url": p.get("trade_url"),
                        "icon": p.get("icon") or "",
                        "note": item.get("note") or "",
                    })

                out_rows.sort(key=lambda x: x["per_map_div"], reverse=True)
                net_map = gross_out - in_cost
                div_hr = net_map * mph
                roi_pct = (net_map / in_cost * 100.0) if in_cost > 0.0001 else 0.0
                basket_trend = round(trend_num / trend_den, 1) if trend_den > 0 else 0.0
                fit = self._evaluate_build_fit(strat, stats, gear_iir)

                missing = [row["name"] for row in in_rows + out_rows
                           if row["source"] == "Missing" and row["qty_per_map"] > 0]
                evaluated.append({
                    "missing_prices": missing,
                    "id": sid,
                    "name": strat["name"],
                    "source": strat.get("source") or "Maxroll 1.0",
                    "category": strat.get("category") or "",
                    "guide_url": strat.get("guide_url") or "",
                    "summary": strat.get("summary") or "",
                    "difficulty": strat.get("difficulty") or 3,
                    "investment": strat.get("investment") or 2,
                    "maps_per_hour": mph,
                    "default_maps_per_hour": strat.get("default_maps_per_hour") or 12,
                    "input_cost_div": round(in_cost, 3),
                    "gross_output_div": round(gross_out, 3),
                    "net_profit_div": None if missing else round(net_map, 3),
                    "div_per_hour": None if missing else round(div_hr, 2),
                    "roi_pct": None if missing else round(roi_pct, 0),
                    "market_trend_7d": basket_trend,
                    "build_fit": fit,
                    "setup": strat.get("setup") or {},
                    "regexes": strat.get("regexes") or [],
                    "inputs": in_rows,
                    "outputs": out_rows,
                })

            evaluated.sort(key=lambda x: (not x["missing_prices"], x["div_per_hour"] or 0), reverse=True)

            # Top market movers across tracked farming drops
            all_ninja = ninja.get("prices") or {}
            tracked_names = {
                o["name"]
                for s in (self._catalog.get("strategies") or [])
                for o in (s.get("outputs") or [])
                if o.get("source") == "ninja"
            }
            movers = []
            for nm in tracked_names:
                p = all_ninja.get(nm)
                if p and p.get("div", 0) >= 0.2:
                    movers.append({
                        "name": nm,
                        "div": round(float(p["div"]), 2),
                        "trend_7d": p.get("trend_7d", 0.0),
                        "category": p.get("category", ""),
                        "icon": p.get("icon", ""),
                    })
            movers.sort(key=lambda x: abs(float(x["trend_7d"] or 0.0)), reverse=True)

            return {
                "league": self.league,
                "patch": self._catalog.get("patch", "1.0.1"),
                "source_note": self._catalog.get("source_note", ""),
                "rates": rates,
                "build_context": {
                    "gear_iir": gear_iir,
                    "dps": round(float(((stats or {}).get("offence") or {}).get("combined_dps") or 0), 0),
                    "ehp": round(float(((stats or {}).get("defence") or {}).get("total_ehp") or 0), 0),
                    "chaos_res": ((stats or {}).get("resistances") or {}).get("chaos"),
                },
                "status": {
                    "ninja_updated_at": ninja.get("updated_at"),
                    "ninja_count": ninja.get("count", 0),
                    "ninja_refreshing": self._ninja_refreshing,
                    "ninja_error": self._last_ninja_error,
                    "ninja_ttl_min": NINJA_TTL_SECONDS // 60,
                    "trade2_updated_at": trade2.get("updated_at"),
                    "trade2_count": len(trade2.get("tablets") or {}),
                    "trade2_refreshing": self._trade2_refreshing,
                    "trade2_progress": self._trade2_progress,
                    "trade2_error": self._last_trade2_error,
                    "trade2_ttl_min": TRADE2_TTL_SECONDS // 60,
                },
                "tablets": trade2.get("tablets") or {},
                "movers": movers[:8],
                "strategies": evaluated,
            }
