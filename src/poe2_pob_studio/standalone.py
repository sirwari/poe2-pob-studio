"""Unified standalone entrypoint for packaged PoE2 PoB Studio desktop builds.

Supports running the local Web UI backend, the stdio MCP server, or the MCP
client configurator from a single frozen PyInstaller executable (`poe2-pob-backend`).
"""

from __future__ import annotations

import sys


def main(argv: list[str] | None = None) -> None:
    args = list(sys.argv[1:] if argv is None else argv)

    mode = "web"
    if args:
        first = args[0].lower()
        if first in ("web", "mcp", "register-mcp", "mcp-register", "auth"):
            mode = first
            args = args[1:]
        elif first == "--mode" and len(args) >= 2:
            mode = args[1].lower()
            args = args[2:]

    if mode == "mcp":
        from poe2_pob_studio.mcp_server import main as mcp_main

        sys.argv = [sys.argv[0], *args]
        mcp_main()
    elif mode in ("register-mcp", "mcp-register"):
        from poe2_pob_studio.mcp_register import main as register_main

        register_main(args)
    elif mode == "auth":
        from poe2_pob_studio.poe_auth import main as auth_main

        sys.argv = [sys.argv[0], *args]
        auth_main()
    else:
        from poe2_pob_studio.web_server import main as web_main

        web_main(args)


if __name__ == "__main__":
    main()
