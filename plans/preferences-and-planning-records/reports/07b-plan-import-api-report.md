---
brief: 07b-plan-import-api
status: complete
result: Implemented the plan import API endpoint, SDK methods, schemas, and supporting delivery repository lookups with comprehensive test coverage.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T22:49:33Z
ended: 2026-11-09T23:12:00Z
attempt: 1
---

# Phase 7b report: Plan import API

## Outcome

The plan import API endpoint `POST /v1/organizations/:organizationId/delivery/projects/:projectId/plan-imports` has been implemented along with SDK method `client.delivery.planImports.create`. Given a parsed planning folder, the import service idempotently creates or updates the Plan, phases, Run, Briefs (with parent hierarchy and dependencies), Decisions (with preserved numbers, provenance, and supersession links), and Executions with Execution Reports. Items edited in 876 since the last import timestamp are detected and reported as conflicts without overwriting authoritative database state. Dry runs produce action predictions without persisting records, and unassigned reports without recorded workers are staged cleanly. All six brief test scenarios were written and verified.

## Changes

| Path | Change |
| ---- | ------ |
| `apps/api/src/modules/delivery/delivery.plan-import.ts` | New service implementing `importPlanningFolder` handling folder parsing, plan/run/phase/brief/decision/execution/report synchronization, conflict detection, and staging. |
| `apps/api/src/modules/delivery/delivery.plan-import.test.ts` | New unit test suite verifying minimal folder creation, idempotent re-import, plan conflict detection, brief conflict detection, dry run predictions, and missing plan validation. |
| `apps/api/src/modules/delivery/delivery.routes.ts` | Registered `POST /delivery/projects/:projectId/plan-imports` under the delivery middleware pair. |
| `apps/api/src/modules/delivery/delivery.controller.ts` | Added `importPlan` controller handler calling `importPlanningFolder`. |
| `apps/api/src/modules/delivery/delivery.repository.ts` | Added `findPlanBySourceRef`, `setPlanSourceRef`, `findDecisionBySourceRef`, and supported optional `number` preservation in `createDecision` for imported decisions. |
| `apps/api/src/http/errors.ts` | Registered `projects/plan-import-invalid` (422) with exact message template and parameter interpolation. |
| `sdk/src/types.ts` | Exported `planImportItemSchema`, `planImportProblemSchema`, `planImportResultSchema`, and `planImportInputSchema`. |
| `sdk/src/resources/delivery.ts` | Added `planImports.create` client method to `createDeliveryResource`. |
| `apps/api/src/modules/delivery/delivery.schemas.ts` | Added optional `number` to `createDecisionBodySchema`. |
| `apps/api/src/modules/delivery/delivery.phase-service.ts` | Passed `number` to `repository.createDecision` when `provenance === 'imported'`. |

## Contracts added or changed

- Route: `POST /v1/organizations/:organizationId/delivery/projects/:projectId/plan-imports`
- SDK method: `client.delivery.planImports.create(organizationId, projectId, body, options)`
- Error code: `projects/plan-import-invalid` (HTTP 422, message: `The planning folder cannot be imported: {reason}`)
- Schemas: `planImportResultSchema`, `planImportInputSchema`, `planImportItemSchema`, `planImportProblemSchema`
- Database helpers: `findDecisionBySourceRef`, `findPlanBySourceRef`, `setPlanSourceRef`

## Decisions taken and deviations

- Step 8 specifies adding an optional `number` to the decision create path for imported decisions so file numbers line up; this was plumbed through `createDecisionBodySchema` and `delivery.phase-service.ts` into `repository.createDecision`.
- When an execution report without a worker already exists in the database with matching `sourceRef`, re-import reports `unchanged` rather than repeating `staged`.
- Execution identity attribution uses `report` sourceRef mapping per step 9.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.plan-import.test.ts` | 6 passed (6) | Observed |
| `pnpm --filter @876/projects exec vitest run src/planning-folder.test.ts` | 6 passed (6) | Observed |
| `pnpm --filter @876/projects exec vitest run src/resources/delivery-plans.test.ts` | 2 passed (2) | Observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.phase-service.test.ts` | 9 passed (9) | Observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.test.ts` | 86 passed (86) | Observed |
| `pnpm test:api:delivery-db` | Failed: database `delivery_test` column `projects_executions.brief_snapshot` missing | could not run here (local test database schema not migrated for recent migrations) |
| `pnpm exec prettier --write <changed files>` | Formatted 10 changed files | Observed |
| `pnpm exec eslint <changed files>` | 0 errors | Observed |

## Out-of-scope edits

- `apps/api/src/modules/delivery/delivery.schemas.ts`: added optional `number` to `createDecisionBodySchema` to enable Step 8 decision number preservation.
- `apps/api/src/modules/delivery/delivery.phase-service.ts`: passed `number` to `repository.createDecision` for imported decisions per Step 8.

## Not done

none

## Notes for the orchestrator

- Phase 7b is complete. Brief 07c (`07c-plans-cli-and-mcp.md`) can now consume `delivery.planImports.create` directly from `@876/projects` to build the CLI commands (`eight76 plans import` / `plans export`), MCP tools (`plan_import`), and manifest support.

## Orchestrator review

Accepted (attempt 1). Brief test file passes (6/6, observed). No optional-call workarounds found.
