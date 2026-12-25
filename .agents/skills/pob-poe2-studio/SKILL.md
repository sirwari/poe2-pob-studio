---
name: pob-poe2-studio
description: >-
  Runbook and 32-tool MCP guide for analyzing, auditing, comparing, and optimizing
  Path of Exile 2 builds with PoE2 PoB Studio (`pob-poe2` MCP server) and managing
  MCP registration across AI clients.
---

# PoE2 PoB Studio Skill (`pob-poe2`)

When helping with a Path of Exile 2 build, passive tree, item upgrade, skill/support gem setup, farming strategy, or `pob-poe2` MCP setup:

1. **Read the full runbook & tool registry:** [docs/MCP_AGENT_RUNBOOK.md](../../../docs/MCP_AGENT_RUNBOOK.md) (also exposed over MCP as `pob://runbook`).
2. **Never guess PoE2 math:** Use the `pob-poe2` MCP tools (`pob_get_stats`, `pob_evaluate_nodes`, `pob_rank_supports`, `pob_compare_item`, `pob_compare_builds`, `pob_get_stat_breakdown`) instead of estimating from PoE1 formulas.
3. **Registering MCP if `pob-poe2` is not yet connected:**
   - Windows: `.\.venv\Scripts\python.exe -m poe2_pob_studio.mcp_register --register all`
   - Linux/macOS: `./.venv/bin/python -m poe2_pob_studio.mcp_register --register all`
   - Or click **AI / MCP** in the PoE2 PoB Studio UI.
