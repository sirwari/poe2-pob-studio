"""Local build storage. Only canonical UUIDs are used as filenames."""

import json
import sqlite3
from contextlib import contextmanager
import os
import tempfile
from pathlib import Path
from uuid import UUID, uuid4

from .history import timestamp


def atomic_write(path, text):
    tmp = tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", delete=False, dir=path.parent)
    try:
        with tmp:
            tmp.write(text)
        os.replace(tmp.name, path)
    finally:
        Path(tmp.name).unlink(missing_ok=True)


def validate(metadata):
    name = metadata.get("name")
    if not isinstance(name, str) or not 1 <= len(name.strip()) <= 100:
        raise ValueError("Build name must be 1–100 characters")
    metadata["name"] = name.strip()
    if not isinstance(metadata.get("notes"), str):
        raise ValueError("Notes must be text")


class Library:
    def __init__(self):
        self.root = Path(os.getenv("POB_STUDIO_LIBRARY_DIR") or
                         "~/.config/pob-poe2-mcp/library").expanduser()
        self.index = self.root / "index.json"

    @contextmanager
    def transaction(self):
        self.root.mkdir(mode=0o700, parents=True, exist_ok=True)
        db = sqlite3.connect(self.root / "studio.sqlite", timeout=15)
        try:
            with db:
                db.execute("BEGIN IMMEDIATE")
                if not db.execute("SELECT 1 FROM sqlite_master WHERE name='builds'").fetchone():
                    db.execute("CREATE TABLE builds(id TEXT PRIMARY KEY, metadata TEXT, xml TEXT)")
                    if self.index.exists():
                        old = json.loads(self.index.read_text(encoding="utf-8"))
                        for key, info in old.items():
                            xml = self._path(key).read_text(encoding="utf-8")
                            db.execute("INSERT INTO builds VALUES(?,?,?)", (key, json.dumps(info), xml))
                yield db
        finally:
            db.close()

    def checkpoint(self, snapshot):
        with self.transaction() as db:
            db.execute("CREATE TABLE IF NOT EXISTS recovery (id INTEGER PRIMARY KEY, at TEXT, name TEXT, label TEXT, xml TEXT)")
            db.execute("INSERT INTO recovery(at,name,label,xml) VALUES(?,?,?,?)",
                       (snapshot.at, snapshot.name, snapshot.label, snapshot.xml))
            db.execute("DELETE FROM recovery WHERE id NOT IN (SELECT id FROM recovery ORDER BY id DESC LIMIT 20)")

    def _read(self, db):
        return {key: json.loads(meta) for key, meta in db.execute("SELECT id,metadata FROM builds")}

    def _write(self, records):
        atomic_write(self.index, json.dumps(records, ensure_ascii=False, indent=2))

    def _path(self, key):
        if not isinstance(key, str) or str(UUID(key)) != key:
            raise ValueError("Invalid build id")
        return self.root / (key + ".xml")

    def list(self, db=None):
        if db is None:
            with self.transaction() as connection:
                return self.list(connection)
        return sorted(self._read(db).values(), key=lambda b: b["updated_at"], reverse=True)

    def get(self, key, db=None):
        self._path(key)
        if db is None:
            with self.transaction() as connection:
                return self.get(key, connection)
        row = db.execute("SELECT metadata,xml FROM builds WHERE id=?", (key,)).fetchone()
        if row is None:
            raise FileNotFoundError("Build not found")
        return json.loads(row[0]), row[1]

    def save(self, body, key=None, *, capture=None, duplicate=None):
        captured = capture() if capture else None
        with self.transaction() as db:
            return self._save(body, key, captured, duplicate, db)

    def _save(self, body, key, captured, duplicate, db):
        records = self._read(db)
        now = timestamp()
        old_xml = xml = None
        if key is not None:
            info, old_xml = self.get(key, db)
        else:
            key = str(uuid4())
            info = {"id": key, "created_at": now, "notes": ""}
        if duplicate:
            original, xml = self.get(duplicate, db)
            info = {**original, "id": key, "created_at": now,
                    "name": original["name"][:93].rstrip() + " (copy)"}
        for field in ("name", "notes"):
            if field in body:
                info[field] = body[field]
        validate(info)
        if captured:
            xml, summary = captured
            info.update(summary)
        info["updated_at"] = now
        records[key] = info
        db.execute("INSERT OR REPLACE INTO builds VALUES(?,?,?)",
                   (key, json.dumps(info), xml if xml is not None else old_xml))
        self.root.mkdir(mode=0o700, parents=True, exist_ok=True)
        path = self._path(key)
        if xml is not None:
            atomic_write(path, xml)
        try:
            self._write(records)
        except Exception:
            if xml is not None:
                if old_xml is None:
                    path.unlink(missing_ok=True)
                else:
                    atomic_write(path, old_xml)
            raise
        return info

    def delete(self, key):
        with self.transaction() as db:
            self._delete(key, db)

    def _delete(self, key, db):
        path = self._path(key)
        records = self._read(db)
        if key not in records:
            raise FileNotFoundError("Build not found")
        info = records.pop(key)
        db.execute("DELETE FROM builds WHERE id=?", (key,))
        self._write(records)
        try:
            path.unlink(missing_ok=True)
        except OSError:
            records[key] = info
            self._write(records)
            raise
