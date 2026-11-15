---
brief: 09b-what-changed
status: complete
result: GET /docs/changes returns completed Runs newest first with outcome, "How it works now", pages and Decisions, and a "What changed" page under Project Docs renders it with an Application filter.
worker:
  harness: antigravity
  account: not exposed
  model: claude-sonnet-5-5
  effort: medium
started: 2026-11-14T23:07:00Z
ended: 2026-11-14T23:11:00Z
attempt: 1
---

# Phase 9b report: What changed

## Confirm first

| Check | Observed |
| ----- | -------- |
| Change Tour function | `software.change-tour.ts#getChangeTour(organizationId, projectRef, issueRef, runId?)` returns `projects.change-tour` for one Issue/Run. It resolves tenant, project and issue, then does 7 queries in parallel per Run (plan body, final reports, accepted Decisions, checks, entity links, repository changes, development links) plus `listTourRuns`. It truncates every field (`whatChanged` 1200, `howItWorksNow` is entity summaries, not the report section) and needs an Issue ref. **Not called per Run**: it does not expose the report sections, and it would cost about 8 queries and an Issue lookup per Run. I reused its selection rule (the orchestrator report first, then the latest) and its read shapes instead. View is paged at 10 Runs. |
| Query joining Runs, changes and Applications | None exists. `project-traces.service.ts` was not used. `RepositoryChange` has `runId`, `RepositoryChangedPath.path`, and `docs.requirements.repository#ownerEntitiesForPaths(db, tenantId, projectId, paths)` maps paths to owning entities. I join them in `docs.changes.repository.ts#ownedEntitiesByRun`. `listEntityRunIds` (SoftwareEntityLink rows) was not used because the brief asks for changed paths. |
| "How it works now" extraction | `extractSections(markdown, [heading, ...synonyms])` from `@876/projects/guidance` with the `walkthrough` section of the `report-implementation` template, as in `docs.why.ts#hasWalkthrough` and `delivery.phase-docs-draft.ts`. I use the same call for `outcome`. |

Initial `git status`: others' uncommitted edits in delivery, `docs/index.ts`, `sdk/src/types.ts` and `docs.known*`. I did not touch them. I removed my own `changes` export from `docs/index.ts` before finishing, since nothing imports it from there. Mid-run the orchestrator committed `aee9a10d`, which included my then-current files. The only diff now is prettier formatting.

## Outcome

Complete. `GET /v1/organizations/:org/projects/:project/docs/changes?entity=&limit=&startingAfter=` returns `projects.docs-changes`. Entries are completed Runs, newest first, capped at 10. With `entity`, only Runs whose changed paths are owned by that entity or its descendants appear. `projects.docs.changes(...)` calls it. The page `/projects/:id/docs/changes` renders the entries with an Application filter and a Next page link.

## Changes

| Path | Change |
| ---- | ------ |
| `sdk/src/types/docs-progressive.ts` | `docsChangeEntrySchema`, `docsChangesSchema`, types `DocsChangeEntry`, `DocsChanges` |
| `sdk/src/resources/docs.ts` | `docs.changes(orgId, projectRef, {entity, limit, startingAfter}, options)` |
| `apps/api/src/modules/docs/docs.changes.repository.ts` | bounded reads: entity tree, completed Runs (keyset), owned entities per Run, final reports, Run pages, Run Decisions |
| `apps/api/src/modules/docs/docs.changes.ts` | `changes(...)` service |
| `apps/api/src/modules/docs/docs.controller.ts`, `docs.routes.ts` | `changes` handler and `GET /changes` |
| `apps/api/src/modules/docs/__tests__/docs.changes.test.ts`, `docs.changes.repository.test.ts` | 12 tests |
| `src/features/docs/components/docs-changes.tsx`, `docs-changes-data.tsx`, `docs-changes.test.tsx` | view, data loader with filter and paging, test |
| `src/app/(app)/projects/[projectId]/docs/changes/page.tsx` | the page `What changed` |

## How it works now

1. `docs.routes.ts` runs `GET /changes` through `docsAccess`, then `docs.controller.ts#changes` validates the query (`limit` at most 10).
2. `docs.changes.ts#changes` resolves tenant and Project, and if `entity` is given resolves it (id, then key) and collects it and its descendants (`descendantIds`).
3. It scans completed Runs in batches of 50 with `listCompletedRuns` (`status: 'completed'`, keyset on `completedAt`, `id`, up to 10 batches). With `entity`, `ownedEntitiesByRun` maps changed paths to owners and keeps Runs owning at least one in scope.
4. For the page of up to 10 Runs it batches three reads: final implementation reports, page revisions (by `runId` or by the Run's Executions), and Decisions by `runId`.
5. Per Run, the orchestrator report comes first, then the newest; `outcome` (600 characters) and `howItWorks` (4000 characters) are the first non-empty section text. No report gives null. A page is `created` if its `createdAt` is at or after the Run's start, otherwise `updated`.
6. `nextCursor` is `completedAt:runId`. `hasMore` is also true when the scan cap was hit.
7. `DocsChangesData` fetches, `DocsChangesView` renders. First file to read: `docs.changes.ts`.

## Contracts added or changed

`docsChangeEntrySchema`, `docsChangesSchema`, `DocsChangeEntry`, `DocsChanges` (SDK, as in the brief); `docs.changes`; route `GET /v1/organizations/:organizationId/projects/:projectRef/docs/changes`.

## Decisions taken and deviations

- Completed means Run status `completed` (the brief says "succeeded"; the enum has no such value).
- Change Tour not called, see Confirm first.
- Decisions: all Decisions with `runId` equal to the Run, any status, at most 50 per Run.
- Page links use `unitKey` through `docsPageHref`, because the contract has no page key. Not verified that the Docs route resolves `unitKey`.
- The report text is the first report section found, per field, so a worker's walkthrough is used if the orchestrator's report lacks one.
- Page and filter text (`Next page`, `All`, `created`, `updated`, the filter label `Application`) is not in the guidance. TODO(guidance) below.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects-api exec vitest run src/modules/docs/__tests__/docs.changes` | 2 files, 12 passed | observed |
| `pnpm exec vitest run src/features/docs/components/docs-changes.test.tsx` | 1 passed | observed |
| `pnpm --filter @876/projects exec vitest run src/resources/docs.test.ts` | 16 passed | observed |
| `pnpm exec eslint` on changed files | 0 errors; 1 pre-existing warning in `docs-progressive.ts` (unused `docsCollectorSnapshotSchema`) | observed |
| `pnpm exec prettier --write` on changed files | formatted | observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/docs` (whole directory) | not run, memory was under 1 GB available and another worker is editing the folder | not run |
| `pnpm test:api:delivery-db` | not run, the DB container was not checked and no DB test was added | not run |
| tsc for root, sdk, api | types not checked on this host | not run |

## Out-of-scope edits

none

## Not done

- TODO(guidance): labels `Next page`, `All`, the filter label `Application`, `created`, `updated`, and the error notice.
- No Run-level test against a real database (the Run, change and path join is only checked with mocked repositories and a Prisma-args test).
- No SDK transport test for `docs.changes`.
- No link from the Docs tabs to `/docs/changes`.
- A Docs page whose key is `changes` would be shadowed by the static route.

## Notes for the orchestrator

- `docs/index.ts` has no `changes` export; the controller imports from `docs.changes.js` directly.
- Commit `aee9a10d` already contains the first versions of my API and SDK files. Prettier-only changes remain uncommitted in `docs.changes.ts` and `docs.changes.repository.test.ts`, plus the new web files.
