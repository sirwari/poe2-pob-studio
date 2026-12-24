"""In-memory timeline for the single local engine session."""

from dataclasses import dataclass
from datetime import datetime, timezone


def timestamp():
    return datetime.now(timezone.utc).isoformat()


def stat_values(stats):
    values = {}
    for section in (stats.get("summary", {}).get("quick_stats", {}),
                    stats.get("offence"), stats.get("defence"), stats.get("resources")):
        values.update(section or {})
    result = {"dps": values.get("combined_dps") or values.get("total_dps") or 0}
    for key in ("full_dps", "life", "energy_shield", "armour", "evasion", "total_ehp"):
        result[key] = values.get(key) or 0
    for element in ("fire", "cold", "lightning", "chaos"):
        key = element + "_res"
        result[key] = stats.get("resistances", {}).get(element, values.get(key)) or 0
    return result


def differences(current, previous):
    # The Lua bridge serializes infinite outputs as strings. Preserve those stats
    # and mark an unquantifiable delta as unavailable.
    result = {}
    for key, value in current.items():
        old = previous[key]
        if value == old:
            result[key] = 0
        elif isinstance(value, (int, float)) and isinstance(old, (int, float)):
            result[key] = value - old
        else:
            result[key] = None
    return result


@dataclass
class Snapshot:
    label: str
    at: str
    xml: str
    name: str
    stats: dict

    @classmethod
    def capture(cls, engine, label, stats=None):
        build = engine.call("export_build_xml")
        stats = stats or engine.call("get_stats")
        name = build.get("build_name") or stats.get("summary", {}).get("build_name") or label
        return cls(label, timestamp(), build["xml"], name, stat_values(stats))

    def restore(self, engine):
        engine.call("load_build_xml", {"xml": self.xml, "name": self.name})


def edit_label(method, body):
    custom = body.get("label")
    if isinstance(custom, str) and custom.strip():
        return custom.strip()
    if method == "modify_tree":
        if body.get("reset"):
            return "Reset passive tree"
        for action in ("allocate", "deallocate"):
            if body.get(action):
                count = len(body[action])
                return f"{action.title()} " + ("node" if count == 1 else f"{count} nodes")
        return "Update passive tree"
    if method == "set_character":
        return "Set main skill" if ("main_socket_group" in body or "main_active_skill" in body) else "Update character"
    if method == "modify_skill_group":
        return "Set main skill" if body.get("set_as_main") else "Update skill group"
    if method == "add_item":
        return "Add item" if body.get("equip") is False else "Equip item"
    return "Update config"


class History:
    def __init__(self):
        self.snapshots = []
        self.cursor = -1

    def baseline(self, engine, label):
        self.snapshots = [Snapshot.capture(engine, label)]
        self.cursor = 0

    def edit(self, engine, method, body):
        label = edit_label(method, body)
        if not self.snapshots:
            self.baseline(engine, "Initial")
        try:
            result = engine.call(method, body)
            stats = engine.call("get_stats")
            snapshot = Snapshot.capture(engine, label, stats)
        except Exception:
            # A bridge method may have applied part of an edit before failing.
            self.snapshots[self.cursor].restore(engine)
            raise
        del self.snapshots[self.cursor + 1:]
        self.snapshots.append(snapshot)
        self.snapshots = self.snapshots[-100:]
        self.cursor = len(self.snapshots) - 1
        return result, stats

    def move(self, engine, index):
        if type(index) is not int or not 0 <= index < len(self.snapshots):
            raise ValueError("History entry unavailable")
        try:
            self.snapshots[index].restore(engine)
        except Exception:
            self.snapshots[self.cursor].restore(engine)
            raise
        self.cursor = index

    def public(self):
        entries = []
        for i, snap in enumerate(self.snapshots):
            previous = self.snapshots[max(i - 1, 0)]
            entries.append(dict(index=i, label=snap.label, at=snap.at, stats=snap.stats,
                                deltas=differences(snap.stats, previous.stats)))
        return {"entries": entries, "cursor": self.cursor}
