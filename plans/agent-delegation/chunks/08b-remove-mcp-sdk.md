# Chunk 08b — Remove old delegation MCP tools and SDK methods

Parent brief: `briefs/08-remove-superseded-delegation.md` — implement **"MCP (mcp/src)"** and **"SDK (sdk/src)"** only.
Depends on: 08a.

Files you own: `mcp/src/**`, `sdk/src/**` (resource methods and contracts used only by removed tools).

Done when: the listed tools, `orchestration_status`, their schemas, policy entries and tests are gone; SDK methods used only by them are gone; kept tools and `delegate*` still pass.

Tests to run: `pnpm --filter @876/projects-mcp test`; SDK tests under the resources you changed; MCP typecheck.
Report: `reports/08b-remove-mcp-sdk-report.md`
