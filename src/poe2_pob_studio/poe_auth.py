"""Official Path of Exile 2 PKCE OAuth client and character fetcher for PoB-PoE2 MCP.

Uses the same GGG OAuth2 PKCE flow and localhost callback ports (49082-49084)
as PathOfBuilding-PoE2 (`src/Classes/PoEAPI.lua` and `src/LaunchServer.lua`).
"""

from __future__ import annotations

import base64
import hashlib
import html
import json
import os
import secrets
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from typing import Any

CLIENT_ID = "pob"
SCOPES = "account:profile account:leagues account:characters account:trade"
AUTHORIZE_URL = "https://www.pathofexile.com/oauth/authorize"
TOKEN_URL = "https://www.pathofexile.com/oauth/token"
API_BASE = "https://api.pathofexile.com"
CALLBACK_PORTS = (49082, 49083, 49084)
USER_AGENT = "OAuth pob/0.27.0 (contact: PathOfBuildingCommunity)"

TOKEN_PATH = Path(
    os.environ.get(
        "POB_POE_AUTH_FILE",
        str(Path.home() / ".config" / "pob-poe2-mcp" / "auth.json"),
    )
)


class PoEAuthError(RuntimeError):
    """Raised on OAuth or GGG PoE API failures."""


def _b64url(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _http_request(
    url: str,
    *,
    method: str = "GET",
    headers: dict[str, str] | None = None,
    data: bytes | None = None,
    timeout: int = 20,
) -> tuple[int, str]:
    req_headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    if headers:
        req_headers.update(headers)
    req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        raise PoEAuthError(f"HTTP {exc.code} from {url}: {body[:400]}") from exc
    except urllib.error.URLError as exc:
        raise PoEAuthError(f"Network error contacting {url}: {exc.reason}") from exc


def load_tokens() -> dict[str, Any] | None:
    if not TOKEN_PATH.exists():
        return None
    try:
        return json.loads(TOKEN_PATH.read_text(encoding="utf-8"))
    except Exception:
        return None


def save_tokens(data: dict[str, Any]) -> None:
    TOKEN_PATH.parent.mkdir(parents=True, exist_ok=True)
    TOKEN_PATH.write_text(json.dumps(data, indent=2), encoding="utf-8")
    try:
        os.chmod(TOKEN_PATH, 0o600)
    except OSError:
        pass


def clear_tokens() -> None:
    if TOKEN_PATH.exists():
        TOKEN_PATH.unlink()


def _exchange_code(code: str, redirect_uri: str, code_verifier: str) -> dict[str, Any]:
    form = urllib.parse.urlencode(
        {
            "client_id": CLIENT_ID,
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": redirect_uri,
            "scope": SCOPES,
            "code_verifier": code_verifier,
        }
    ).encode("utf-8")
    _, body = _http_request(
        TOKEN_URL,
        method="POST",
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        data=form,
    )
    tok = json.loads(body)
    if "access_token" not in tok:
        raise PoEAuthError(f"Token response missing access_token: {body[:300]}")
    now = int(time.time())
    saved = {
        "access_token": tok["access_token"],
        "refresh_token": tok.get("refresh_token"),
        "token_expiry": now + int(tok.get("expires_in", 3600)),
        "username": tok.get("username"),
        "scope": tok.get("scope", SCOPES),
        "updated_at": now,
    }
    save_tokens(saved)
    return saved


def refresh_access_token(tokens: dict[str, Any]) -> dict[str, Any]:
    refresh_token = tokens.get("refresh_token")
    if not refresh_token:
        raise PoEAuthError("No refresh_token saved; run pob_auth_start to sign in again.")
    form = urllib.parse.urlencode(
        {
            "client_id": CLIENT_ID,
            "grant_type": "refresh_token",
            "refresh_token": refresh_token,
        }
    ).encode("utf-8")
    _, body = _http_request(
        TOKEN_URL,
        method="POST",
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        data=form,
    )
    tok = json.loads(body)
    if "access_token" not in tok:
        raise PoEAuthError(f"Refresh failed: {body[:300]}")
    now = int(time.time())
    saved = {
        "access_token": tok["access_token"],
        "refresh_token": tok.get("refresh_token", refresh_token),
        "token_expiry": now + int(tok.get("expires_in", 3600)),
        "username": tok.get("username") or tokens.get("username"),
        "scope": tok.get("scope", SCOPES),
        "updated_at": now,
    }
    save_tokens(saved)
    return saved


def get_valid_access_token() -> str:
    tokens = load_tokens()
    if not tokens or not tokens.get("access_token"):
        raise PoEAuthError(
            "Not signed in to Path of Exile. Call pob_auth_start to authorize in your browser."
        )
    if int(tokens.get("token_expiry", 0)) <= int(time.time()) + 60:
        tokens = refresh_access_token(tokens)
    return str(tokens["access_token"])


def api_get_json(endpoint: str) -> Any:
    token = get_valid_access_token()
    url = f"{API_BASE}{endpoint}"
    try:
        _, body = _http_request(url, headers={"Authorization": f"Bearer {token}"})
        return json.loads(body)
    except PoEAuthError as exc:
        if "HTTP 401" in str(exc):
            tokens = load_tokens()
            if tokens and tokens.get("refresh_token"):
                tokens = refresh_access_token(tokens)
                _, body = _http_request(
                    url, headers={"Authorization": f"Bearer {tokens['access_token']}"}
                )
                return json.loads(body)
        raise


def list_characters(realm: str = "poe2") -> list[dict[str, Any]]:
    endpoint = "/character" if realm == "pc" else f"/character/{urllib.parse.quote(realm)}"
    data = api_get_json(endpoint)
    chars = data.get("characters", data) if isinstance(data, dict) else data
    if not isinstance(chars, list):
        raise PoEAuthError(f"Unexpected character list response: {str(data)[:300]}")
    return chars


def fetch_character(character_name: str, realm: str = "poe2") -> dict[str, Any]:
    encoded_name = urllib.parse.quote(character_name, safe="")
    endpoint = (
        f"/character/{encoded_name}"
        if realm == "pc"
        else f"/character/{urllib.parse.quote(realm)}/{encoded_name}"
    )
    data = api_get_json(endpoint)
    if isinstance(data, dict) and "character" in data:
        return data
    if isinstance(data, dict):
        return {"character": data}
    raise PoEAuthError(f"Unexpected character response for '{character_name}'")


# Background OAuth callback session manager
class _OAuthSessionManager:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._server: HTTPServer | None = None
        self._thread: threading.Thread | None = None
        self.state: str = "idle"  # idle | waiting | success | error
        self.error: str | None = None
        self.auth_url: str | None = None
        self.port: int | None = None

    def _stop_locked(self) -> None:
        if self._server is not None:
            try:
                self._server.shutdown()
                self._server.server_close()
            except Exception:
                pass
            self._server = None

    def start(self, open_browser: bool = True, timeout_seconds: int = 300) -> dict[str, Any]:
        with self._lock:
            self._stop_locked()
            self.state = "waiting"
            self.error = None

            code_verifier = _b64url(secrets.token_bytes(32))
            code_challenge = _b64url(hashlib.sha256(code_verifier.encode("ascii")).digest())
            expected_state = secrets.token_hex(8)

            server: HTTPServer | None = None
            bound_port: int | None = None
            last_err: Exception | None = None
            mgr = self

            class CallbackHandler(BaseHTTPRequestHandler):
                def log_message(self, format: str, *args: Any) -> None:
                    pass

                def do_GET(self) -> None:
                    parsed = urllib.parse.urlparse(self.path)
                    qs = urllib.parse.parse_qs(parsed.query)
                    if parsed.path != "/" and not qs:
                        self.send_response(404)
                        self.end_headers()
                        return

                    err = qs.get("error", [None])[0]
                    code = qs.get("code", [None])[0]
                    state = qs.get("state", [None])[0]

                    if err:
                        err_desc = qs.get("error_description", [err])[0]
                        mgr.state = "error"
                        mgr.error = f"GGG OAuth error: {err_desc}"
                        body = _render_html("Authentication Failed", mgr.error, ok=False)
                        self._send_html(400, body)
                    elif not code or state != expected_state:
                        mgr.state = "error"
                        mgr.error = "Invalid or mismatched OAuth callback state."
                        body = _render_html("Authentication Failed", mgr.error, ok=False)
                        self._send_html(400, body)
                    else:
                        try:
                            redirect_uri = f"http://localhost:{bound_port}"
                            tok = _exchange_code(code, redirect_uri, code_verifier)
                            mgr.state = "success"
                            mgr.error = None
                            who = tok.get("username") or "your Path of Exile account"
                            body = _render_html(
                                "PoB-PoE2 MCP Authentication Complete",
                                f"Signed in as {who}. You can close this tab and return to Antigravity.",
                                ok=True,
                            )
                            self._send_html(200, body)
                        except Exception as exc:
                            mgr.state = "error"
                            mgr.error = str(exc)
                            body = _render_html("Token Exchange Failed", mgr.error, ok=False)
                            self._send_html(500, body)

                    threading.Thread(target=mgr._stop_locked_safe, daemon=True).start()

                def _send_html(self, status_code: int, content: str) -> None:
                    encoded = content.encode("utf-8")
                    self.send_response(status_code)
                    self.send_header("Content-Type", "text/html; charset=utf-8")
                    self.send_header("Content-Length", str(len(encoded)))
                    self.end_headers()
                    self.wfile.write(encoded)

            for port in CALLBACK_PORTS:
                try:
                    server = HTTPServer(("127.0.0.1", port), CallbackHandler)
                    bound_port = port
                    break
                except OSError as exc:
                    last_err = exc

            if server is None or bound_port is None:
                self.state = "error"
                self.error = f"Could not bind callback ports {CALLBACK_PORTS}: {last_err}"
                raise PoEAuthError(self.error)

            redirect_uri = f"http://localhost:{bound_port}"
            params = urllib.parse.urlencode(
                {
                    "client_id": CLIENT_ID,
                    "response_type": "code",
                    "scope": SCOPES,
                    "state": expected_state,
                    "code_challenge": code_challenge,
                    "code_challenge_method": "S256",
                    "redirect_uri": redirect_uri,
                }
            )
            auth_url = f"{AUTHORIZE_URL}?{params}"
            self._server = server
            self.port = bound_port
            self.auth_url = auth_url

            def _serve() -> None:
                try:
                    server.serve_forever(poll_interval=0.25)
                except Exception:
                    pass

            self._thread = threading.Thread(target=_serve, daemon=True)
            self._thread.start()

            def _timeout_watcher() -> None:
                time.sleep(timeout_seconds)
                with mgr._lock:
                    if mgr._server is server and mgr.state == "waiting":
                        mgr.state = "error"
                        mgr.error = f"Timed out after {timeout_seconds}s waiting for browser authorization."
                        mgr._stop_locked()

            threading.Thread(target=_timeout_watcher, daemon=True).start()

            opened = False
            if open_browser:
                try:
                    opened = bool(webbrowser.open(auth_url))
                except Exception:
                    opened = False

            return {
                "status": "waiting_for_authorization",
                "auth_url": auth_url,
                "callback_url": redirect_uri,
                "browser_opened": opened,
                "timeout_seconds": timeout_seconds,
                "instructions": (
                    "Open auth_url in your browser, sign in to pathofexile.com, and click Authorize. "
                    "Once the browser shows 'Authentication Complete', call pob_auth_status or pob_import_character."
                ),
            }

    def _stop_locked_safe(self) -> None:
        with self._lock:
            self._stop_locked()

    def status(self) -> dict[str, Any]:
        tokens = load_tokens()
        now = int(time.time())
        authenticated = bool(tokens and tokens.get("access_token"))
        expires_in = (int(tokens["token_expiry"]) - now) if (tokens and tokens.get("token_expiry")) else None
        return {
            "authenticated": authenticated,
            "has_refresh_token": bool(tokens and tokens.get("refresh_token")),
            "username": tokens.get("username") if tokens else None,
            "expires_in_seconds": expires_in,
            "token_file": str(TOKEN_PATH),
            "pending_flow_state": self.state,
            "pending_flow_error": self.error,
        }


def _render_html(title: str, message: str, *, ok: bool) -> str:
    color = "#4CAF50" if ok else "#f44336"
    return f"""<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>{html.escape(title)}</title>
<style>
body{{font-family:sans-serif;background:#121212;color:#fff;display:flex;justify-content:center;align-items:center;height:100vh;margin:0}}
.card{{background:#1e1e1e;padding:24px 32px;border-radius:10px;max-width:460px;text-align:center;box-shadow:0 4px 16px rgba(0,0,0,.4)}}
h1{{color:{color};font-size:22px;margin-top:0}}
p{{color:#ddd;line-height:1.5}}
</style></head>
<body><div class="card"><h1>{html.escape(title)}</h1><p>{html.escape(message)}</p></div></body></html>"""


oauth_manager = _OAuthSessionManager()


def fetch_build_site_code(url: str) -> str:
    """Fetch a raw PoB share code from a pobb.in or poe.ninja build URL."""
    u = url.strip()
    if "pobb.in/" in u:
        slug = u.split("pobb.in/", 1)[1].strip("/")
        if slug.startswith("pob/"):
            slug = slug[4:]
        raw_url = f"https://pobb.in/pob/{slug}"
    elif "poe.ninja/" in u and "/pob/" in u:
        slug = u.split("/pob/", 1)[1].strip("/")
        if slug.startswith("raw/"):
            slug = slug[4:]
        raw_url = f"https://poe.ninja/poe2/pob/raw/{slug}"
    else:
        raise PoEAuthError(f"Unsupported build URL (expected pobb.in or poe.ninja/poe2/pob/...): {url}")
    _, body = _http_request(raw_url, headers={"Accept": "text/plain"})
    return body.strip()


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "status"
    if cmd == "status":
        print(json.dumps(oauth_manager.status(), indent=2))
    elif cmd == "login":
        no_browser = "--no-browser" in sys.argv
        info = oauth_manager.start(open_browser=not no_browser, timeout_seconds=300)
        print(json.dumps(info, indent=2), flush=True)
        while oauth_manager.state == "waiting":
            time.sleep(0.5)
        print(json.dumps(oauth_manager.status(), indent=2), flush=True)
        if oauth_manager.state != "success":
            sys.exit(1)
    elif cmd == "list":
        realm = sys.argv[2] if len(sys.argv) > 2 else "poe2"
        print(json.dumps(list_characters(realm), indent=2))
    elif cmd == "fetch":
        name = sys.argv[2]
        realm = sys.argv[3] if len(sys.argv) > 3 else "poe2"
        print(json.dumps(fetch_character(name, realm), indent=2))
    elif cmd == "logout":
        clear_tokens()
        print("Cleared saved OAuth tokens.")
    else:
        print("Usage: poe_auth.py [status|login [--no-browser]|list [realm]|fetch <name> [realm]|logout]")
        sys.exit(2)
