# Phase 4d report: leftovers

## What changed
- `sdk/src/guidance/agent-instructions.ts`: `MCP_CHARTER` kept (seed.ts still uses it for `projects-core`) but rewritten with agent-text §7 phrases: `guidance_resolve` → `projects_context`, `guidance_get` → `projects_read resource guidance`, `brief_context` → "the Brief you pass to projects_context". `seed.ts` needed no edit.
- Operations reference page:
  - `sdk/src/doc-generator-contracts.ts`: `mcpRegistrySnapshotSchema` accepts optional `operations` (id, resource, action, route, effect, summary, inputSchema, cli).
  - `sdk/src/doc-generators.ts`: `generateMcpToolRegistry` renders an "Operations" section grouped by resource (table + per-operation schema details); operations enter the fingerprint.
  - `apps/api/src/modules/docs/docs.catalog.ts` + `docs.catalog.repository.ts`: `mcpOperationsFrom`; menu groups "Operations: <Resource>", anchored by operation id.
  - `mcp/src/scripts/export-tool-registry.ts`: the snapshot now includes `operations`; `--operations` still prints the bare catalog.
- `cli/src/release.test.ts`: `makeUnit` sets `publicChangelog: false` (the schema default makes the field required in the output type).
- Tests added: `sdk/src/doc-generators.test.ts` (operations section, ordering, fingerprint), `docs.catalog.test.ts` (operation groups).

## Decisions made
- Rewrote the charter rather than deleting it: `projects-core` is a seeded guidance artifact that needs a body.
- Put `operations` in the existing snapshot (optional field) instead of a second page, so one collector run feeds the Tools and Operations sections.

## Checks
- `pnpm --dir sdk exec vitest run src/doc-generators.test.ts src/guidance src/doc-generator-contracts` -> 8 files, 127 passed -> observed
- `pnpm --dir apps/api exec vitest run src/modules/docs/__tests__/docs.catalog.test.ts src/modules/docs/__tests__/docs.collectors.test.ts` -> 2 files, 81 passed -> observed
- `pnpm --dir mcp exec vitest run src/docs-collectors.test.ts` -> 19 passed (the earlier failure is fixed) -> observed
- `pnpm --dir cli typecheck` -> no errors -> observed
- `rg "guidance_resolve|guidance_get|brief_context" sdk/src/guidance` (non-test) -> only `resolver.ts:299` `fetchWith: 'guidance_get'`, the contract literal still awaiting a decision -> observed
- `pnpm --dir sdk typecheck`, `pnpm --dir apps/api typecheck` -> not-run (OOM on this host, per 04a)
- Rendering of the generated page in the docs UI against a real collector run -> not-run

## TODO(guidance)
- None.

## What is left
- Decide the `fetchWith: 'guidance_get'` contract value (04a).
- sdk/api typecheck on a larger host.
- Run the docs collector so the stored page gains the Operations section.
