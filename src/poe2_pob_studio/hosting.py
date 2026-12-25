"""Authenticated single-worker Studio service, intended for a TLS reverse proxy."""
import base64
import hmac
import json
import os
import re
from pathlib import Path

from starlette.requests import Request
from starlette.responses import JSONResponse

from .web_server import create_app


class Hosted:
    def __init__(self, users, root, factory=create_app):
        if not users or any(not re.fullmatch(r"[a-z0-9_-]{1,48}", name)
                            or not isinstance(secret, str) or len(secret) < 20
                            for name, secret in users.items()):
            raise ValueError("Configure lowercase user IDs and secrets of at least 20 characters.")
        self.users = users
        self.root = Path(root)
        self.factory = factory
        self.sessions = {}

    async def __call__(self, scope, receive, send):
        if scope["type"] == "lifespan":
            while True:
                event = await receive()
                if event["type"] == "lifespan.startup":
                    await send({"type":"lifespan.startup.complete"})
                else:
                    for app in self.sessions.values():
                        studio = app.state.studio
                        if studio._engine and hasattr(studio._engine, "close"):
                            studio._engine.close()
                        if studio._farming:
                            studio._farming.stop()
                    await send({"type":"lifespan.shutdown.complete"})
                    return
        if scope["type"] != "http":
            return
        req = Request(scope)
        headers = req.headers
        try:
            scheme, encoded = headers.get("authorization", "").split()
            user, secret = base64.b64decode(encoded, validate=True).decode().split(":", 1)
            valid = scheme.lower() == "basic" and user in self.users and hmac.compare_digest(
                secret.encode(), self.users[user].encode())
        except (ValueError, UnicodeError):
            valid = False
        if not valid:
            response = JSONResponse({"error":"Sign in to Studio"}, 401,
                                    headers={"WWW-Authenticate":'Basic realm="Studio"'})
            return await response(scope, receive, send)
        path = scope["path"]
        if (path.startswith(("/api/auth", "/api/mcp", "/api/craft/optimize", "/api/upgrades",
                             "/api/farming/refresh")) or
                (req.method not in ("GET", "HEAD") and
                 (headers.get("sec-fetch-site", "same-origin") != "same-origin" or
                  not headers.get("content-type", "").startswith("application/json")))):
            return await JSONResponse({"error":"Use the local Studio for this operation"}, 403)(scope, receive, send)
        if user not in self.sessions:
            app = self.factory()
            studio = app.state.studio
            studio.hosted = True
            studio.library.root = self.root / user
            studio.library.index = studio.library.root / "index.json"
            self.sessions[user] = app

        async def private_send(message):
            if message["type"] == "http.response.start":
                message["headers"] = [(k,v) for k,v in message["headers"]
                                      if k.lower() not in (b"access-control-allow-origin", b"cache-control")]
                message["headers"].append((b"cache-control", b"private, no-store"))
            await send(message)
        await self.sessions[user](scope, receive, private_send)


def hosted_app():
    return Hosted(json.loads(os.environ["POB_STUDIO_USERS"]),
                  os.getenv("POB_HOSTED_ROOT", str(Path.home()/".poe2-studio-hosted")))

