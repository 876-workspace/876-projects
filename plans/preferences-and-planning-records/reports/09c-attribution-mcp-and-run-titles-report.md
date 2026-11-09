---
brief: 09c-attribution-mcp-and-run-titles
status: complete
result: Added code_attribution_get MCP tool, enforced descriptive Run title validation rules, and updated tool descriptions.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T21:59:49Z
ended: 2026-11-09T22:22:30Z
attempt: 1
---

# Phase 9c report: code_attribution_get and descriptive Run titles

## Outcome

Complete. `code_attribution_get` is registered as an MCP tool with read-only annotations, backed by `handleCodeAttributionGet` and formatters `formatAttributionByPath` and `formatAttributionByExecution` matching runtime-text §11. The `runs_create` MCP tool description and `title` parameter description now instruct workers to provide descriptive titles and avoid placeholder titles like "Run 1". In the Projects API, `createRun` and `updateRun` enforce that Run titles are non-blank and do not match `/^run\s*#?\s*\d+$/i`, rejecting placeholder titles with the 422 error code `projects/run-title-required`. All unit tests, formatter tests, server integration tests, lint checks, and MCP TypeScript checks pass cleanly.

## Changes

| Path | Change |
| ---- | ------ |
| `apps/api/src/http/errors.ts` | Added `projects/run-title-required` error with 422 status and exact message |
| `apps/api/src/modules/delivery/delivery.schemas.ts` | Allowed string title up to 300 chars in `createRunBodySchema` and `updateRunBodySchema` to let blank/placeholder values reach service validation |
| `apps/api/src/modules/delivery/delivery.service.ts` | Enforced non-blank and non-placeholder Run title validation in `createRun` and `updateRun` |
| `apps/api/src/modules/delivery/delivery.run-titles.test.ts` | Added unit tests verifying rejection of placeholder/blank titles and acceptance of valid descriptive titles |
| `mcp/src/schemas.ts` | Added `codeAttributionGetSchema` (with refinement requiring `execution` or both `repository` and `path`), `codeAttributionGetOutputSchema`, `CodeAttributionGetArgs`, and updated `runsCreateSchema.title` description |
| `mcp/src/format.ts` | Added `formatAttributionByPath` and `formatAttributionByExecution` formatters producing exact §11 lines |
| `mcp/src/handlers.ts` | Added `handleCodeAttributionGet` handler calling `client.delivery.attribution.get` |
| `mcp/src/tool-definitions.ts` | Registered `code_attribution_get` tool with read-only annotations, and updated `runs_create` tool description |
| `mcp/src/tool-policy.ts` | Added `code_attribution_get: withAgent(read('issue.read'))` |
| `mcp/src/server.test.ts` | Updated registered tool count to 202 and added `code_attribution_get` to expected sorted tool list |
| `mcp/src/attribution-tools.test.ts` | Added tests for attribution formatters (all 5 cases), schema/parameter descriptions against tools.md, tool policy, and handler behavior |

## Contracts added or changed

- Error code: `projects/run-title-required` (422, `Give the Run a title that says what it delivers.`)
- MCP tool: `code_attribution_get` (read; profiles: agent, orchestrator, full; capability: `issue.read`)
  - Input schema: `repository` (string, optional), `path` (string, max 1000, optional), `execution` (string, optional), `limit` (int 1-200, optional). Refined so either `execution`, or both `repository` and `path`, must be provided.
  - Output schema: `codeAttributionGetOutputSchema`
- MCP tool description update: `runs_create` description replaced with Phase 09 guidance text.
- MCP parameter description update: `runs_create` parameter `title` description replaced with `What the Run delivers, in plain words; shown wherever the Run appears.`

## Decisions taken and deviations

- In `mcp/src/server.test.ts`, the total tool count was updated from 201 to 202 and `code_attribution_get` was inserted into the sorted tool name expectation array to keep integration tests green with the new tool registered.
- In `mcp/src/schemas.ts`, `codeAttributionGetOutputSchema` was defined as a `z.object` with optional fields representing either path attribution (`items`) or execution attribution (`execution`, `paths`, `commits`, etc.) so that MCP tools satisfy the object output schema requirement tested in `server.test.ts`.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.run-titles.test.ts` | 2 passed (2) | Observed |
| `pnpm --filter @876/projects-mcp exec vitest run src/attribution-tools.test.ts` | 11 passed (11) | Observed |
| `pnpm --filter @876/projects-mcp exec vitest run src/server.test.ts` | 9 passed (9) | Observed |
| `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | Clean exit 0 | Observed |
| `pnpm exec eslint apps/api/src/http/errors.ts apps/api/src/modules/delivery/delivery.schemas.ts apps/api/src/modules/delivery/delivery.service.ts apps/api/src/modules/delivery/delivery.run-titles.test.ts mcp/src/tool-definitions.ts mcp/src/schemas.ts mcp/src/handlers.ts mcp/src/format.ts mcp/src/tool-policy.ts mcp/src/server.test.ts mcp/src/attribution-tools.test.ts` | Clean exit 0 (0 errors) | Observed |
| `pnpm exec prettier --write apps/api/src/http/errors.ts apps/api/src/modules/delivery/delivery.schemas.ts apps/api/src/modules/delivery/delivery.service.ts apps/api/src/modules/delivery/delivery.run-titles.test.ts mcp/src/tool-definitions.ts mcp/src/schemas.ts mcp/src/handlers.ts mcp/src/format.ts mcp/src/tool-policy.ts mcp/src/server.test.ts mcp/src/attribution-tools.test.ts` | Formatted | Observed |
| Types check for `apps/api` and `sdk` | types not checked on this host | Not run (host memory limits per shared rules §4) |

## Out-of-scope edits

- `mcp/src/server.test.ts`: Updated tool count assertion from 201 to 202 and added `code_attribution_get` to the sorted tools list to maintain suite greenness after registering the new tool.

## Not done

none

## Notes for the orchestrator

- `code_attribution_get` is registered and functional for both path-level and execution-level queries.
- `createRun` and `updateRun` reject non-descriptive titles matching `/^run\s*#?\s*\d+$/i` and blank titles with `projects/run-title-required`.
- UI display of Run titles is deferred to Phase 12 as noted in the brief.

## Orchestrator review (attempt 1)

Verdict: accepted with fixes (see 05a review F02: tool count updated by agy3 Sonnet low)
Checks: as in the 05a review (full mcp and delivery suites) — observed
