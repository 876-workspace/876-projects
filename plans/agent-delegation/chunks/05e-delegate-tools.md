# Chunk 05e — MCP delegate tools, CLI delegate, docs

Parent brief: `briefs/05-managed-delegation-and-routing.md` — implement **§F and §G only**.
Depends on: 05d.

Files you own: `mcp/src/delegate-tools.ts` (new), `mcp/src/server.ts` (registration), `mcp/src/tool-policy.ts`, `cli/src/cli.ts` (`eight76 delegate`), `cli/README.md`, `docs/projects/mcp-agent-guide.md`, new `docs/architecture/agent-routing.md`, tests.
Not in this chunk: removing old tools (Phase 08), notices (Phase 06).

Done when:

- `delegate`, `delegation_status`, `delegation_wait`, `delegation_cancel` exist with descriptions and parameter text verbatim from `guidance/tools.md`, results and summaries from `guidance/runtime-text.md` §3–§4.
- `delegate` creates the delegation through the API, ensures the daemon, starts it; with the daemon unreachable it returns `queued` and the native command (runtime-text §3).
- `delegation_cancel` refuses non-owned processes with `projects/not-process-owner`.
- `eight76 delegate` mirrors the tool flags from §F.
- Tests from §F's test list.

Tests to run: the new MCP and CLI tests; MCP typecheck; CLI typecheck once.
Report: `reports/05e-delegate-tools-report.md`
