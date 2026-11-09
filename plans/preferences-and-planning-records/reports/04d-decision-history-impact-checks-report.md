---
brief: 04d-decision-history-impact-checks
status: complete
result: Implemented read-only Decision revision history, impact analysis, and deterministic project consistency checks with routes and SDK schemas.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T20:23:08Z
ended: 2026-11-09T20:40:00Z
attempt: 1
---

# Phase 4d report: Decision history, impact and consistency checks

## Outcome

Complete. Added SDK schemas (`decisionRevisionSchema`, `decisionHistorySchema`, `decisionImpactSchema`, `decisionCheckSchema`) and inferred TypeScript types in `sdk/src/types.ts`. Added repository read functions `listDecisionRevisions` (ordered newest first) and `listProjectDecisionsWithReferences` in `apps/api/src/modules/delivery/delivery.repository.ts`. Implemented service functions `decisionHistory`, `decisionImpact`, and `decisionChecks` in `apps/api/src/modules/delivery/delivery.decision-insights.ts`. Registered HTTP routes `GET /delivery/decisions/:decisionId/revisions`, `GET /delivery/decisions/:decisionId/impact`, and `GET /delivery/projects/:projectId/decisions/checks` in `apps/api/src/modules/delivery/delivery.routes.ts` with controller handlers in `delivery.controller.ts`. Verified with 16 vitest tests covering history, impact filtering, all check findings, and controller routing, as well as 68 SDK types vitest tests.

## Changes

| Path | Change |
| ---- | ------ |
| `sdk/src/types.ts` | Added `decisionRevisionSchema`, `decisionHistorySchema`, `decisionImpactSchema`, `decisionCheckSchema`, and types `DecisionRevision`, `DecisionHistory`, `ImpactItem`, `DecisionImpact`, `DecisionCheck` |
| `sdk/src/types.test.ts` | Added tests verifying schema validation for decision revisions, history, impact items, and check findings |
| `apps/api/src/modules/delivery/delivery.repository.ts` | Added `DecisionRevisionRow` type and repository read functions `listDecisionRevisions` and `listProjectDecisionsWithReferences` |
| `apps/api/src/modules/delivery/delivery.decision-insights.ts` | Implemented `decisionHistory`, `decisionImpact`, and deterministic `decisionChecks` service methods |
| `apps/api/src/modules/delivery/delivery.decision-insights.test.ts` | Added unit and controller route tests for history, impact, and consistency checks |
| `apps/api/src/modules/delivery/delivery.controller.ts` | Added controller handlers `decisionHistory`, `decisionImpact`, and `decisionChecks` |
| `apps/api/src/modules/delivery/delivery.routes.ts` | Added route mappings for `/delivery/decisions/:decisionId/revisions`, `/delivery/decisions/:decisionId/impact`, and `/delivery/projects/:projectId/decisions/checks` |

## Contracts added or changed

- HTTP Endpoints:
  - `GET /delivery/decisions/:decisionId/revisions` → returns `ServiceResult<DecisionHistory>`
  - `GET /delivery/decisions/:decisionId/impact` → returns `ServiceResult<DecisionImpact>`
  - `GET /delivery/projects/:projectId/decisions/checks` → returns `ServiceResult<DecisionCheck[]>`
- SDK Schemas and Types:
  - `decisionRevisionSchema`, `DecisionRevision`
  - `decisionHistorySchema`, `DecisionHistory`
  - `impactItem` (schema), `ImpactItem`
  - `decisionImpactSchema`, `DecisionImpact`
  - `decisionCheckSchema`, `DecisionCheck`
- Repository Functions:
  - `listDecisionRevisions(tenantId: string, decisionId: string): Promise<DecisionRevisionRow[]>`
  - `listProjectDecisionsWithReferences(tenantId: string, projectId: string): Promise<(DecisionRow & { references: DecisionReferenceRow[] })[]>`

## Decisions taken and deviations

- In `decisionChecks`, conflict pairs are reported once with the lexicographically smaller decision id as `decisionId` and the other decision's display id in the detail text (`Conflicts with {displayId of the other}.`).
- In `duplicate-source` checks, other display IDs are sorted and formatted as comma-separated values (`Same source as D02, D03.`).
- In `decisionImpact`, code-path items resolve the path label from the segment after `repositoryId:`, verify repository existence, and set status to `null`.
- Briefs with terminal status (`completed`, `failed`, `superseded`) are dropped from impact results. Execution and report targets are skipped.
- Missing targets are omitted from impact items (they are caught by `decisionChecks` as `dangling-reference`).

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.decision-insights.test.ts` | 1 test file passed, 16 passed | Observed |
| `pnpm --filter @876/projects exec vitest run src/types` | 5 test files passed, 68 passed | Observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.decision-references.test.ts` | 1 test file passed, 8 passed | Observed |
| `pnpm exec eslint apps/api/src/modules/delivery/delivery.decision-insights.ts apps/api/src/modules/delivery/delivery.decision-insights.test.ts sdk/src/types.ts sdk/src/types.test.ts` | 0 errors, 0 warnings | Observed |
| `pnpm exec prettier --write <changed files>` | Formatted cleanly | Observed |

## Out-of-scope edits

none

## Not done

none

## Notes for the orchestrator

- Phase 04e can use the schemas `decisionRevisionSchema`, `decisionHistorySchema`, `decisionImpactSchema`, and `decisionCheckSchema` already exported in `sdk/src/types.ts` to implement SDK resource methods and MCP tools.
- `/delivery/projects/:projectId/decisions/checks` is registered before `/delivery/projects/:projectId/decisions` in `delivery.routes.ts`.

## Orchestrator review (attempt 1)

Verdict: accepted
### Findings
F01 — `delivery.decision-insights.ts` queries `prisma` directly for superseded-by rows instead of going through `delivery.repository.ts` · suggestion · maintainability · cause: implementation. Evidence: `decisionHistory`. Required fix: none now; move into the repository when the module is next touched.
Checks: `vitest run delivery.decision-insights.test.ts` (api) — 16 passed — observed; `vitest run src/types` (sdk) — 68 passed — observed; API types — not checked on this host
