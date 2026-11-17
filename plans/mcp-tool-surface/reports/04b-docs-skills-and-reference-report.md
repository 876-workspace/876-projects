# Phase 4b report: docs, skills, templates and the MCP reference

Status: partial. Export script, prose and README are done; the reader-facing reference pages cannot change without edits outside this phase's ownership (below).

## Data flow (Confirm first)
`pnpm --dir mcp tools:export` (`mcp/src/scripts/export-tool-registry.ts`) writes an `McpRegistrySnapshot` (`{ tools: [{ name, description, inputSchema, outputSchema }] }`, strict schema in `sdk/src/doc-generator-contracts.ts`). The API collector (`apps/api/src/modules/docs/docs.collectors.ts`, collector key `mcp-tools`, generator `mcp-tool-registry`) turns it into one generated page in the `MCP tools` set; `docs.catalog.ts` builds the menu by grouping tool names on the first underscore segment, anchored on the raw name; `sdk/src/doc-generators.ts` renders the table. `src/features/docs` renders the stored page; it holds no tool list.
Profiles: the only `PROJECTS_MCP_PROFILE` mention under `docs/` was `docs/architecture/agents-docs-contract.md`; profile prose also in `agent-delegation.md`, `projects-guidance.md`, `mcp/templates/templates/876-projects-agent-rule.md`.

## What changed
- `mcp/src/scripts/export-tool-registry.ts`: now builds the real server with `buildProjectsMcpServerWithRegistry`, lists tools over the in-memory transport (`collectMcpToolSnapshot`) and returns `{ snapshot, operations }`. `exportToolRegistry()` is now async. CLI: `pnpm --dir mcp tools:export` prints the snapshot (6 tools, sorted); `pnpm --dir mcp tools:export --operations` prints the catalog `{ id, resource, action, route, effect, summary, inputSchema, cli? }` sorted by id (241 entries).
- `mcp/README.md`: new "Tools" table (six rows), "Budget" (links D07), "Operator commands" (the route=cli rows as `eight76` commands), "Working practice".
- `docs/projects/mcp-agent-guide.md`: new "Tools" section (one section replaces profile text; the six tools, same for every caller, per-operation authorization); legacy names rewritten.
- `docs/architecture/{agents-docs-contract,agent-delegation,projects-guidance}.md`: profile paragraphs replaced; `PROJECTS_MCP_PROFILE` removed; `applicability.tools` documented as operation ids.
- 36+ further docs, `.agents/skills`, `.agents/rules`, `AGENTS.md` (tool lines only), `README.md`, `mcp/templates/**` (hook matchers and agent rule), `src/features/docs/mobile-consumption.md`, `tests/ui/docs/fixtures.ts` (comments): legacy tool names rewritten with the agent-text section 7 table; `delegate` (the tool) -> `delegate.start` workflow.
- `docs/architecture/editions-feature-map.md` rows 37/43 to match `sdk/src/product/editions.ts`.

## Reference page lists (before / after)
- Before (generated from the old registry): set `MCP tools`, one page, menu groups by first underscore segment, about 229 anchored tools (issue, plan, docs, run, ...).
- After the export: the snapshot holds 6 tools, so the same pipeline yields one page with one group (`projects`) and six anchors. Not done: the per-tool pages and the grouped "Operations" page. They need (a) `mcpRegistrySnapshotSchema` (strict, `sdk/src/doc-generator-contracts.ts`) to accept an `operations` array, (b) `sdk/src/doc-generators.ts` to render it grouped by resource, (c) `apps/api/src/modules/docs/docs.catalog.ts` grouping updated. All are in `sdk/**`/`apps/**`, forbidden to this phase. The `--operations` output is ready to feed that change. No new component was needed in `src/features/docs`.

## Decisions made
- Kept the snapshot contract unchanged (adding a field would be rejected by the strict schema) and published the catalog as a second output of the same script.
- `src/features/docs/components/docs-reference.test.tsx` uses `docs_check` as a sample tool name for a generic renderer; left as a fixture.
- Seed "migration" text in `docs/history/**`, `docs/implementation/standalone-decoupling/inventory.json`: history, left as written.

## Checks
- `pnpm check:instructions` -> "Instruction hygiene passed: 54 rule files, 6 indexes" -> observed
- `pnpm --dir mcp tools:export` -> 6 tools (`projects_context`, `projects_describe`, `projects_read`, `projects_session`, `projects_workflow`, `projects_write`) -> observed
- `pnpm --dir mcp tools:export --operations` -> 241 `"id"` entries -> observed
- `pnpm exec vitest run src/features/docs` -> 27 files, 181 passed -> observed
- `rg -n "PROJECTS_MCP_PROFILE" docs mcp/README.md scripts/agent-tools/README.md .agents README.md AGENTS.md` -> no hits -> observed
- legacy-name `rg` over owned paths -> remaining: `docs-reference.test.tsx` fixture names, resource names that equal an old tool name (`review_quality`, `project_update`), history -> observed
- `pnpm --dir mcp exec vitest run src/docs-collectors.test.ts` -> 1 failed (`exports every tool name in MCP_TOOL_POLICY once...`: `exportToolRegistry()` now async and returns `{ snapshot, operations }`) -> observed

## For mcp/src (not edited)
- `mcp/src/docs-collectors.test.ts:1075`: use `const exported = (await exportToolRegistry()).snapshot`; replace the "every tool in MCP_TOOL_POLICY" assertion with "the six gateway tool names"; the later `outputSchema` assertion will also need relaxing (D05: gateway tools have no output schema; not yet observed).
- `scripts/agent-tools/README.md` was not changed (no legacy names, no profile mentions).

## TODO(guidance)
- None.

## What is left
- The sdk/api change for the Operations page (above).
- Fix `docs-collectors.test.ts` in mcp/src.
