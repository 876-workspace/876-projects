---
size: medium
---

# Phase 4b: Docs, skills, templates and the MCP reference

Decisions: D01, D02. Text: `guidance/agent-text.md` §7. Needs Phase 3b committed. Runs in parallel with 4a, 4c and 5.

## Goal

Every document, skill, rule, template and README describes the six tools, and the MCP tools reference in the docs product shows six tools plus the operation catalog instead of 229 tools.

## Owns

- `docs/**`, `mcp/README.md`, `scripts/agent-tools/README.md`, `README.md`, `AGENTS.md` (only lines that name tools; keep its structure and the Next.js block), `.agents/rules/**`, `.agents/skills/**`, `mcp/templates/**`
- `mcp/src/scripts/export-tool-registry.ts` and what it writes
- `src/features/docs/**` and `tests/ui/**`, only where they name legacy tools or render the MCP tools reference
- `plans/mcp-tool-surface/reports/04b-docs-skills-and-reference-report.md`

## Forbidden

`mcp/src/**` other than `scripts/export-tool-registry.ts`, `sdk/**`, `apps/**`, `cli/**`, every other `plans/**` folder (history stays as written).

## Confirm first

- How the docs product's MCP tools reference set is produced. Start at `mcp/src/scripts/export-tool-registry.ts` (`pnpm --dir mcp tools:export`) and the `src/features/docs` components that render reference sets (`docs-reference.test.tsx` names tools). Record the data flow in the report.
- Which pages under `docs/` describe profiles (`PROJECTS_MCP_PROFILE`, agent/worker/orchestrator/minimal/reader/full).

## Steps

1. **`export-tool-registry.ts`.** Export the six tools from `buildProjectsMcpServerWithRegistry` (definitions as listed), plus the registry catalog: `{ id, resource, action, route, effect, summary, inputSchema (compact JSON Schema), cli? }` sorted by id. Update what consumes the export so the reference shows:
   - one page per tool (from `tools.json`);
   - an "Operations" page grouped by resource, generated from the catalog.

   Page and section titles shown to readers: `MCP tools` (set) and `Operations` (page). Use the existing reference page anatomy; add no new component unless the existing ones can't render a grouped list (then report it).
2. **Prose.**
   - Replace profile documentation with one section, "Tools", that lists the six tools and states that every caller sees the same six and authorization is per operation.
   - Delete `PROJECTS_MCP_PROFILE` from every setup and env table.
   - Apply §7 to every legacy tool mention.
   - Agent-facing passages (skills, rules, templates an agent reads) follow §7 strictly, with `TODO(guidance)` where it doesn't fit. Human-facing docs may be reworded for grammar.
3. **`mcp/README.md`.** Replace the tool count and profile sections with a "Tools" table (name, purpose from `tools.json`), a "Budget" line linking D07, and "Operator commands" (the `route=cli` rows → `eight76` commands).
4. Run `pnpm check:instructions`.

## Verification

- `pnpm check:instructions` passes.
- `pnpm --dir mcp tools:export` runs and its output has 6 tools.
- The docs reference tests: `pnpm exec vitest run src/features/docs` (scoped).
- `rg -n "PROJECTS_MCP_PROFILE" docs mcp/README.md scripts/agent-tools/README.md .agents README.md AGENTS.md` has no hits.
- The legacy-name `rg` (as in 4a) over your paths has no hits outside TODO lines and explained words.

## Done when

The checks are green; the report includes before/after page lists for the MCP tools reference.
