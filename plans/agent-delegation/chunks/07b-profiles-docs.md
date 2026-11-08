# Chunk 07b — Default tool profiles, docs, AGENTS.md, scripts

Parent brief: `briefs/07-guidance-profiles-and-docs.md` — implement **§B and §C only**.
Depends on: 07a.

Files you own: `mcp/src/tool-policy.ts`, `mcp/src/config.ts` (defaults), `scripts/agent-tools/876-projects-mcp`, `scripts/claude/allow-orchestrator-auto-mode.sh` (+ test), `AGENTS.md`, the docs §C lists, new `docs/architecture/agent-delegation.md`, `cli/README.md`, `mcp/README.md`.

Done when: profile memberships match §B (report tool counts before/after; list missing tool names); the wrapper no longer defaults `PROJECTS_MCP_PROFILE=full`; `docs/architecture/agent-delegation.md` stands alone; AGENTS.md lineage wording updated and `pnpm check:instructions` passes.

Tests to run: tool-policy tests, `pnpm check:instructions`, MCP typecheck.
Report: `reports/07b-profiles-docs-report.md`
