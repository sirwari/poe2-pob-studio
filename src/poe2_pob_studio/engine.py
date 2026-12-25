"""Persistent LuaJIT worker process manager for Path of Building (PoE2)."""

from __future__ import annotations

import base64
import json
import os
import subprocess
import threading
import zlib
from pathlib import Path
from typing import Any

from .config import (
    find_luajit_in_runtime,
    resolve_bridge_script,
    resolve_pob_dir,
    resolve_runtime_dir,
)


def decode_pob_code(code: str, *, max_bytes: int | None = None) -> str:
    """Decode a Path of Building share code (URL-safe base64 + zlib) into XML text."""
    cleaned = "".join(code.split())
    pad = (-len(cleaned)) % 4
    if pad:
        cleaned += "=" * pad
    raw = base64.urlsafe_b64decode(cleaned.encode("ascii"))
    if max_bytes is None:
        return zlib.decompress(raw).decode("utf-8")
    decoder = zlib.decompressobj()
    xml = decoder.decompress(raw, max_bytes + 1)
    if len(xml) > max_bytes:
        raise ValueError("Decoded build is too large")
    if not decoder.eof:
        raise ValueError("Incomplete compressed build")
    return xml.decode("utf-8")


def encode_pob_code(xml_text: str) -> str:
    """Encode a Path of Building XML string into a shareable PoB code."""
    compressed = zlib.compress(xml_text.encode("utf-8"), level=9)
    return base64.urlsafe_b64encode(compressed).decode("ascii")


class PoBEngineError(RuntimeError):
    """Raised when the PoB LuaJIT engine returns an error or crashes."""


class PoBEngine:
    """Thread-safe persistent client for Path of Building-PoE2 running via LuaJIT."""

    def __init__(
        self,
        pob_dir: Path | None = None,
        runtime_dir: Path | None = None,
        bridge_script: Path | None = None,
    ) -> None:
        self.pob_dir = pob_dir or resolve_pob_dir()
        self.src_dir = self.pob_dir / "src"
        self.runtime_dir = runtime_dir or resolve_runtime_dir(self.pob_dir)
        self.bridge_script = bridge_script or resolve_bridge_script()
        env_bin = os.environ.get("POB_LUAJIT_BIN")
        if env_bin:
            self.luajit_bin = Path(env_bin)
        else:
            found_bin = find_luajit_in_runtime(self.runtime_dir)
            default_name = "luajit.exe" if os.name == "nt" else "luajit"
            self.luajit_bin = found_bin or (self.runtime_dir / "bin" / default_name)
        self._lock = threading.Lock()
        self._proc: subprocess.Popen[str] | None = None
        self._req_id = 0
        self.startup_info: dict[str, Any] = {}

    def _start_locked(self) -> None:
        if self._proc is not None and self._proc.poll() is None:
            return

        env = os.environ.copy()
        env["LUA_PATH"] = "../runtime/lua/?.lua;../runtime/lua/?/init.lua;./?.lua;;"
        bin_dir = str(self.runtime_dir / "bin")
        lib_dir = str(self.runtime_dir / "lib")
        if os.name == "nt":
            env["LUA_CPATH"] = (
                f"{self.runtime_dir / 'lib' / '?.dll'};"
                f"{self.runtime_dir / 'bin' / '?.dll'};;"
            )
            existing_path = env.get("PATH", "")
            env["PATH"] = f"{bin_dir};{lib_dir};{existing_path}" if existing_path else f"{bin_dir};{lib_dir}"
        else:
            env["LUA_CPATH"] = f"{self.runtime_dir / 'lib' / '?.so'};;"
            existing_ld = env.get("LD_LIBRARY_PATH", "")
            env["LD_LIBRARY_PATH"] = f"{lib_dir}:{existing_ld}" if existing_ld else lib_dir

        creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0) if os.name == "nt" else 0
        self._proc = subprocess.Popen(
            [str(self.luajit_bin), str(self.bridge_script)],
            cwd=str(self.src_dir),
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            bufsize=1,
            env=env,
            creationflags=creationflags,
        )

        stderr_tail: list[str] = []

        def _drain_stderr(pipe: Any) -> None:
            try:
                for line in pipe:
                    if len(stderr_tail) < 80:
                        stderr_tail.append(line)
            except Exception:
                pass

        if self._proc.stderr is not None:
            threading.Thread(target=_drain_stderr, args=(self._proc.stderr,), daemon=True).start()

        assert self._proc.stdout is not None
        ready_line = self._proc.stdout.readline()
        if not ready_line:
            stderr_out = "".join(stderr_tail)
            self.close_locked()
            raise PoBEngineError(f"PoB LuaJIT bridge failed to start:\n{stderr_out}")
        try:
            self.startup_info = json.loads(ready_line)
        except json.JSONDecodeError as exc:
            stderr_out = "".join(stderr_tail)
            self.close_locked()
            raise PoBEngineError(
                f"Invalid startup line from PoB bridge: {ready_line!r}\n{stderr_out}"
            ) from exc

    def close_locked(self) -> None:
        if self._proc is not None:
            try:
                if self._proc.stdin:
                    self._proc.stdin.close()
                self._proc.terminate()
                self._proc.wait(timeout=3)
            except Exception:
                try:
                    self._proc.kill()
                except Exception:
                    pass
            self._proc = None

    def close(self) -> None:
        with self._lock:
            self.close_locked()

    def call(self, method: str, params: dict[str, Any] | None = None) -> Any:
        with self._lock:
            self._start_locked()
            assert (
                self._proc is not None
                and self._proc.stdin is not None
                and self._proc.stdout is not None
            )

            self._req_id += 1
            req = {"id": self._req_id, "method": method, "params": params or {}}
            payload = json.dumps(req) + "\n"
            try:
                self._proc.stdin.write(payload)
                self._proc.stdin.flush()
                resp_line = self._proc.stdout.readline()
            except BrokenPipeError:
                self.close_locked()
                raise PoBEngineError("PoB LuaJIT worker pipe broke; retry the call.")

            if not resp_line:
                self.close_locked()
                raise PoBEngineError("PoB LuaJIT worker exited unexpectedly.")

            resp = json.loads(resp_line)
            if "error" in resp and resp["error"]:
                raise PoBEngineError(str(resp["error"]))
            return resp.get("result")
