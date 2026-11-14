---
brief: 08c-why-panel
status: complete
result: Entity pages show a "Why it is this way" panel fed by GET docs/why (Decisions, background, changing Runs).
worker:
  harness: claude
  account: claude
  model: claude-sonnet-5-5
  effort: low
started: 2026-11-14T01:20:00Z
ended: 2026-11-14T01:35:00Z
attempt: 2
---

# Phase 8c report: The "Why it is this way" panel

## Outcome

Complete. A previous worker left Decisions and background working but `changedBy` returned `[]`. This attempt added the Runs read and the walkthrough flag, and tests. The route, controller, SDK method, panel and page wiring are in place.

## Changes

| Path | Change |
| ---- | ------ |
| apps/api/src/modules/docs/docs.why.ts | Decisions (entity and its pages, `governs`), ordering, background, `changedBy` with `hasWalkthrough` |
| apps/api/src/modules/docs/docs.why.repository.ts | new: bounded Run and final implementation report reads |
| apps/api/src/modules/docs/docs.routes.ts, docs.controller.ts, index.ts | `GET /docs/why?entity=` |
| apps/api/src/modules/software/software.service.ts, index.ts | `listEntityRunIds` (run-subject SoftwareEntityLinks of an entity) |
| sdk/src/types/docs-progressive.ts, sdk/src/resources/docs.ts (+test) | `docsWhySchema`, `docs.why()` |
| src/features/docs/components/docs-why-panel.tsx, docs-why-data.tsx (+tests) | panel and loader |
| src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx | panel after page content when the page has an entity |
| src/features/collaboration/components/plan-documents.tsx (+test) | `id` on each document row so Background links anchor |
| apps/api/src/modules/docs/__tests__/docs.why*.test.ts | API tests |

## How it works now

Start at `docs.controller.ts#why`, which calls `docs.why.ts#why`. It resolves tenant, project and entity, collects Decisions through `listDecisionsForTarget` (entity and each of its pages, relation `governs`), de-duplicates, orders in-force first then newest, caps at 20. For each it reads references via `listDecisionReferences` with `canReadPlans` (redaction and missing `planId` come from that owner) and keeps `supports` references to `plan-document` as background; superseded Decisions get `supersededBy`. Runs: `software#listEntityRunIds` gives run links of the entity; `docs.why.repository.ts` loads up to 10 Runs (newest completed first) and their final implementation reports; `hasWalkthrough` is true when the report has the "How it works now" section (same `extractSections` / `report-implementation` template as 08b). First file to read: `docs.why.ts`.

## Contracts added or changed

`docsWhySchema` / `DocsWhy` (as in the brief), `docs.why(organizationId, projectRef, entity)`, `GET /v1/organizations/:org/projects/:project/docs/why?entity=`, software export `listEntityRunIds`.

## Decisions taken and deviations

- No existing entity-to-Runs read exists (no `recentRuns` in the entity detail). I used the entity's run-subject `SoftwareEntityLink`s (the same links the entity detail returns) and added the minimal `listEntityRunIds` export plus a small docs repository for the Run and report rows. RepositoryChange is not read.
- `In another project` label is not used: Decisions and Runs here are scoped to the Project.
- The Run report link uses `/runs/<id>?section=reports#reports`; I did not verify that anchor exists in the Run page.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects-api exec vitest run src/modules/docs src/modules/software` | 28 files passed, 7 skipped; 203 passed | observed |
| `pnpm --filter @876/projects exec vitest run src/resources/docs.test.ts` | 7 passed | observed |
| `pnpm exec vitest run src/features/docs` | 13 files, 62 passed | observed |
| `pnpm exec vitest run src/features/collaboration/components/plan-documents` | passed | observed |
| `pnpm test:api:delivery-db` | container `876-projects-issues-test-postgres` not running | could not run here |
| eslint and prettier on changed API files | clean | observed |
| Type checks (root, sdk, api) | | not run (host limits); re-read for null/BigInt (`completedAt` converted with `Number`) |

## Out-of-scope edits

- apps/api/src/modules/software/software.service.ts, index.ts: the only way to read an entity's Run links from the docs module.
- src/features/collaboration/components/plan-documents.tsx and test: row anchors for background links.
- src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx: panel placement.

## Not done

- DB-backed test of the Runs read (`pnpm test:api:delivery-db`).
- Confirm the `?section=reports#reports` anchor on the Run page.

## Notes for the orchestrator

Phase 10 files were not touched. Nothing committed.

## Orchestrator review (attempt 2, Sonnet)

Diff read; API docs/software 203, SDK docs 7, web docs 62 tests pass (observed). Not run: DB integration, SDK/API type checks (host limit). Run-page report anchor matches the existing section=reports#reports pattern.
