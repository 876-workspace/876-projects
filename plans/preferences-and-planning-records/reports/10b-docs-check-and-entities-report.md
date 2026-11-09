---
brief: 10b-docs-check-and-entities
status: complete
result: Added governing Decisions and stale doc page detection to checkUnits, exposed software entity governing Decisions route and SDK method, and added runtime text section 13 formatting in docs_check.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T21:45:43Z
ended: 2026-11-09T22:04:00Z
attempt: 1
---

# Phase 10b report: Decisions in docs_check and on software entities

## Outcome

Complete. `docs_check` (`checkUnits`) now resolves governing Decisions for input code paths (capped at 20 paths with Decisions) and identifies doc pages in the project that have at least one `possiblyStale` section and at least one `doc` reference from a Decision that is `superseded`, `rejected`, or updated after the page's last published revision (capped at 50 pages). These additions are wrapped in try/catch and return empty arrays on error without failing `docs_check`. Software entities expose a `GET /software/entities/:entityId/decisions` route returning direct decision references via `listForTarget`, and the SDK provides `software.entityDecisions(org, entityId)`. The MCP `docs_check` text output appends the exact lines specified in runtime text §13 for governing Decisions and stale doc pages. All tests in `src/modules/docs` and `src/modules/software` pass, and MCP typecheck is clean.

## Changes

| Path | Change |
| ---- | ------ |
| `sdk/src/types/docs-units.ts` | Added `decisions` and `staleFromDecisions` fields to `docsCheckUnitsResultSchema`; added optional `repositoryId` to `docsCheckUnitsInputSchema` |
| `apps/api/src/modules/docs/docs.units.ts` | Updated `checkUnits` to query governing Decisions and detect stale doc pages linked to Decisions, returning empty arrays on error |
| `apps/api/src/modules/docs/__tests__/docs.units.test.ts` | Added unit tests for governing decisions, stale pages detection, and error recovery in `checkUnits` |
| `apps/api/src/modules/software/software.controller.ts` | Added `decisions` controller function returning `listForTarget` for `software-entity` |
| `apps/api/src/modules/software/software.routes.ts` | Registered `/:entityRef/decisions` (along with route aliases) using standard auth and module middleware |
| `apps/api/src/modules/software/software.routes.test.ts` | Added tests verifying entity decisions route returns direct references |
| `sdk/src/resources/software.ts` | Added `entityDecisions` method returning `AppliedDecision[]` |
| `sdk/src/resources/software.test.ts` | Added test verifying `entityDecisions` request method and path |
| `mcp/src/docs-unit-tools.ts` | Appended runtime text §13 lines for governing Decisions and stale doc pages in `formatDocsCheck` |
| `mcp/src/docs-unit-tools.test.ts` | Updated mock state for `checkUnits` and added test for §13 formatting |

## Contracts added or changed

- `docsCheckUnitsResultSchema` in `sdk/src/types/docs-units.ts` gains `decisions: z.array(z.object({ path: z.string(), decisions: z.array(z.object({ id: z.string(), displayId: z.string().nullable(), planKey: z.string().nullable(), title: z.string(), status: z.string() })) })).default([])` and `staleFromDecisions: z.array(z.object({ pageId: z.string(), title: z.string(), decisionIds: z.array(z.string()), labels: z.array(z.string()).default([]) })).default([])`.
- `docsCheckUnitsInputSchema` in `sdk/src/types/docs-units.ts` gains `repositoryId: z.string().min(1).max(200).optional()`.
- Route `GET /software-entities/:entityRef/decisions` (with aliases `/software/entities/:entityId/decisions` and `/entities/:entityId/decisions`).
- SDK method `software.entityDecisions(organizationId: string, entityId: string, options?: RequestOptions)`.

## Decisions taken and deviations

- In `checkUnits`, when a doc page has no published revision timestamp (`publishedRevisionId` or revisions with `publishedAt`), the maximum `updatedAt` of its `possiblyStale` sections was used to check whether a linked Decision was updated after it.
- In `staleFromDecisions`, added `labels: string[]` in the schema and API to supply Decision titles and statuses needed for MCP §13 formatting, built the same way as the per-path line (`{planKey}/{displayId} {title} [{status}]` or `{displayId} {title} [{status}]`).
- In `software.routes.ts`, registered route aliases `['/:entityRef/decisions', '/entities/:entityId/decisions', '/software/entities/:entityId/decisions']` to support both the parent router mount (`.../software-entities`) and the brief's path `GET /software/entities/:entityId/decisions`.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects-api exec vitest run src/modules/docs src/modules/software` | 23 test files passed, 157 passed (197 total, 40 skipped) | Observed |
| `pnpm --filter @876/projects-mcp exec vitest run src/docs-unit-tools.test.ts` | 1 test file passed, 8 tests passed | Observed |
| `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | Clean typecheck, exit code 0 | Observed |
| `pnpm --filter @876/projects exec vitest run src/resources/software.test.ts` | 1 test file passed, 3 tests passed | Observed |
| `pnpm --filter @876/projects exec vitest run src/resources/docs.test.ts` | 1 test file passed, 6 tests passed | Observed |
| `pnpm exec prettier --write <changed files>` | Formatted all 10 changed files cleanly | Observed |
| `pnpm exec eslint <changed files>` | Passed with 0 errors (1 pre-existing warning) | Observed |

## Out-of-scope edits

none

## Not done

none

## Notes for the orchestrator

none

## Orchestrator review (attempt 1)

Verdict: accepted
### Findings
none.
Checks: `vitest run src/modules/docs src/modules/software` (api) — 23 files, 157 passed, 40 skipped — observed; `vitest run src/docs-unit` (mcp) — 8 passed — observed; `vitest run src/resources src/types` (sdk) — 450 passed — observed
