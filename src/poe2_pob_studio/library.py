"""Local build storage. Only canonical UUIDs are used as filenames."""

import json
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

    def _read(self):
        if not self.index.exists():
            return {}
        return json.loads(self.index.read_text(encoding="utf-8"))

    def _write(self, records):
        atomic_write(self.index, json.dumps(records, ensure_ascii=False, indent=2))

    def _path(self, key):
        if not isinstance(key, str) or str(UUID(key)) != key:
            raise ValueError("Invalid build id")
        return self.root / (key + ".xml")

    def list(self):
        return sorted(self._read().values(), key=lambda b: b["updated_at"], reverse=True)

    def get(self, key):
        path = self._path(key)
        info = self._read().get(key)
        if info is None:
            raise FileNotFoundError("Build not found")
        return info, path.read_text(encoding="utf-8")

    def save(self, body, key=None, *, capture=None, duplicate=None):
        records = self._read()
        now = timestamp()
        old_xml = xml = None
        if key is not None:
            info, old_xml = self.get(key)
        else:
            key = str(uuid4())
            info = {"id": key, "created_at": now, "notes": ""}
        if duplicate:
            original, xml = self.get(duplicate)
            info = {**original, "id": key, "created_at": now,
                    "name": original["name"][:93].rstrip() + " (copy)"}
        for field in ("name", "notes"):
            if field in body:
                info[field] = body[field]
        validate(info)
        if capture:
            xml, summary = capture()
            info.update(summary)
        info["updated_at"] = now
        records[key] = info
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
        path = self._path(key)
        records = self._read()
        if key not in records:
            raise FileNotFoundError("Build not found")
        info = records.pop(key)
        self._write(records)
        try:
            path.unlink(missing_ok=True)
        except OSError:
            records[key] = info
            self._write(records)
            raise
