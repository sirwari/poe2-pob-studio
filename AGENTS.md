# AGENTS.md — PoE2 PoB Studio

- **AI Agent MCP Runbook & 32-Tool Registry:** See [docs/MCP_AGENT_RUNBOOK.md](docs/MCP_AGENT_RUNBOOK.md) for registering and operating the `pob-poe2` headless Path of Building (PoE2) MCP server.
- **Testing (no LuaJIT required):** Run `python -m unittest discover -s tests -v` (using `.venv`) and `node --check` on JS files in `src/poe2_pob_studio/static/` and `desktop/`.
- **Portable Desktop App Packaging:** See `desktop/` and `build-portable.ps1` / `build-portable.sh`.
