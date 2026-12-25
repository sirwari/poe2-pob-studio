"""Per-library records, recovery points, and version-preserving remote sync."""
import hashlib
import json
import math
import os
import sqlite3
import time
import urllib.request
from urllib.parse import urlsplit

from .build_ops import xml_metadata


def records(studio, body):
    library = studio.library
    action = body.get("action", "list")
    with library.transaction() as db:
        db.execute("CREATE TABLE IF NOT EXISTS runs(id INTEGER PRIMARY KEY, strategy TEXT, maps INTEGER, cost REAL, loot REAL, minutes REAL, created INTEGER)")
        db.execute("CREATE TABLE IF NOT EXISTS guides(id INTEGER PRIMARY KEY, name TEXT, notes TEXT, build TEXT, url TEXT)")
        if action == "run":
            strategy = str(body.get("strategy", "")).strip()
            maps = body["maps"]
            values = [float(body[k]) for k in ("cost", "loot", "minutes")]
            if (not strategy or type(maps) is not int or maps < 1 or values[-1] <= 0
                    or any(not math.isfinite(v) or v < 0 for v in values)):
                raise ValueError("Provide a strategy, map count, non-negative totals and elapsed minutes.")
            db.execute("INSERT INTO runs VALUES(NULL,?,?,?,?,?,?)", (strategy, maps, *values, int(time.time())))
        elif action == "guide":
            name = body["name"].strip()
            url = body.get("url", "").strip()
            if not name or (url and urlsplit(url).scheme != "https"):
                raise ValueError("Provide a name and a valid HTTPS link if used.")
            key = body.get("build", "")
            if key:
                library.get(key, db)
            db.execute("INSERT INTO guides VALUES(NULL,?,?,?,?)", (name, body["notes"], key, url))
        elif action == "remove":
            table = {"runs": "runs", "guides": "guides"}[body["table"]]
            db.execute(f"DELETE FROM {table} WHERE id=?", (body["id"],))
        elif action == "restore":
            row = db.execute("SELECT name,xml FROM recovery WHERE id=?", (body["id"],)).fetchone()
            if not row:
                raise ValueError("Recovery point expired.")
        elif action != "list":
            raise ValueError("Unknown workspace action")
        if action != "restore":
            db.row_factory = sqlite3.Row
            def rows(sql):
                return [dict(r) for r in db.execute(sql)]
            exists = db.execute("SELECT 1 FROM sqlite_master WHERE name='recovery'").fetchone()
            return dict(runs=rows("SELECT * FROM runs ORDER BY id DESC"),
                        guides=rows("SELECT * FROM guides ORDER BY id DESC"),
                        recovery=rows("SELECT id,name,label,at FROM recovery ORDER BY id DESC") if exists else [],
                        builds=library.list(db), hosted=getattr(studio, "hosted", False))
    studio.load(row[0], xml=row[1])
    return {"ok": True}


def version(entry):
    return hashlib.sha256(json.dumps(entry, sort_keys=True).encode()).hexdigest()


def export_versions(library):
    result = {}
    with library.transaction() as db:
        for info in library.list(db):
            _, xml = library.get(info["id"], db)
            entry = dict(name=info["name"], notes=info.get("notes", ""), xml=xml)
            result[version(entry)] = entry
    return result


def import_versions(library, incoming):
    if not isinstance(incoming, dict):
        raise ValueError("Expected build versions.")
    staged = []
    for key, entry in incoming.items():
        if version(entry) != key or set(entry) != {"name", "notes", "xml"}:
            raise ValueError("Invalid snapshot")
        meta = xml_metadata(entry["xml"])
        staged.append((key, entry, {k:meta.get(k) for k in ("class_name","level","ascendancy_name","main_skill")}))
    count = 0
    with library.transaction() as db:
        db.execute("CREATE TABLE IF NOT EXISTS versions(hash TEXT PRIMARY KEY)")
        for info in library.list(db):
            _, xml = library.get(info["id"], db)
            key = version(dict(name=info["name"], notes=info.get("notes", ""), xml=xml))
            db.execute("INSERT OR IGNORE INTO versions VALUES(?)", (key,))
        for key, entry, meta in staged:
            if db.execute("INSERT OR IGNORE INTO versions VALUES(?)", (key,)).rowcount:
                library._save(entry, None, (entry["xml"], meta), None, db)
                count += 1
    return count


class LocalOnlyRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise ValueError("Use the final Studio HTTPS address.")


def synchronize(studio, body):
    if getattr(studio, "hosted", False):
        count = import_versions(studio.library, body["versions"])
        return dict(added=count, versions=export_versions(studio.library))
    url = os.getenv("POB_SYNC_URL", "").rstrip("/")
    auth = os.getenv("POB_SYNC_AUTH", "")
    if urlsplit(url).scheme != "https" or ":" not in auth:
        raise ValueError("Configure POB_SYNC_URL and POB_SYNC_AUTH on the desktop first.")
    from base64 import b64encode
    payload = json.dumps({"versions": export_versions(studio.library)}).encode()
    request = urllib.request.Request(url + "/api/sync", data=payload, headers={
        "Content-Type":"application/json", "Authorization":"Basic " + b64encode(auth.encode()).decode()})
    with urllib.request.build_opener(LocalOnlyRedirect).open(request, timeout=30) as response:
        result = json.load(response)
    return dict(uploaded=result["added"], downloaded=import_versions(studio.library, result["versions"]))

