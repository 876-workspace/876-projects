---
size: medium
---

# Phase 5: Security and protocol tests

Decisions: D03, D04, D07. Needs Phase 3b committed. Runs in parallel with Phase 4.

## Goal

Tests prove the gateway can't do anything a direct legacy call couldn't, that discovery never over-promises, and that the surface is stable under the MCP 2026-07-28 rules.

## Owns

- `mcp/src/gateway/security.test.ts`, `mcp/src/gateway/protocol.test.ts` (new)
- `mcp/src/__fixtures__/principals.ts` (new, if the existing fixtures lack these principals)
- `plans/mcp-tool-surface/reports/05-security-and-protocol-report.md`

## Forbidden

All non-test source. A failing test that shows a real defect is a result: leave it as a normal failing test, mark it in the report as a **Defect** with file:line of the cause, and don't fix the source. The orchestrator routes the fix.

## Principals

Build from the existing fixtures (`handlers.test-fixtures.ts`, `authorization.test.ts`):

- **Worker A**: delegation token scoped to Issue PROJ-1, run R1.
- **Worker B**: token scoped to PROJ-2.
- **Orchestrator**: session role orchestrator.
- **Agent**: service key, no role.
- **Revoked**: Worker A's token after revocation.
- **Other org**: a principal of another organization.

## Tests: `security.test.ts`

1. For every route `write` and `workflow` operation in the registry, table-driven: Worker A is allowed through the gateway **iff** `policyPreview` allows it and the legacy policy allowed it before (compare against `MCP_TOOL_POLICY` capability and grant semantics). No operation is allowed for a worker that the legacy worker policy denied.
2. Worker A writing PROJ-2 through `projects_write` is refused. In a batch `[PROJ-1, PROJ-2]`, PROJ-1 succeeds and PROJ-2 fails with no PROJ-2 data in the result.
3. Worker A reading PROJ-2 gives `PROJ-2: not found.`, the same text as a nonexistent key.
4. Other-org refs are never found, through read, write, workflow or context.
5. A revoked token is refused on every tool.
6. Unknown resource, action, workflow and extra fields (`additionalProperties`) are rejected before any handler runs (spy on handlers).
7. Destructive actions without `confirm` call no handler.
8. A route `cli` op through any tool calls no handler and returns the operator-only text.
9. A repeated `idempotencyKey` calls the handler once.
10. `projects_describe` for each principal lists only operations whose dispatch succeeds authorization for that principal on an in-scope target (sample one target per resource), and lists no Cloud pack operation in a Community build.
11. A feature-off operation is absent from `describe` and refused by dispatch.

## Tests: `protocol.test.ts`

1. `tools/list` is byte-identical across: before and after `projects_session start` role orchestrator, after a feature-cache change, across all principals, and across two server instances.
2. No `notifications/tools/list_changed` is sent during a session that starts, changes role, changes features and ends (spy on the transport).
3. Every tool's `inputSchema` is valid JSON Schema 2020-12 with no `$schema` key and `additionalProperties: false` at the top level; no `outputSchema`.
4. `initialize` instructions ≤ 2,500 chars.
5. Every tool has `title` and `annotations.title` equal to `tools.json`, and every result starts with its §5.1 first line.
6. Annotations: `projects_read` and `projects_describe` are `readOnlyHint: true`; `projects_write` and `projects_workflow` are `destructiveHint: true`.

## Verification

`pnpm --dir mcp exec vitest run src/gateway/security.test.ts src/gateway/protocol.test.ts`. Report every failure as a Defect with its cause.

## Done when

Every test exists and runs. The report lists zero Defects, or each one with its cause.
