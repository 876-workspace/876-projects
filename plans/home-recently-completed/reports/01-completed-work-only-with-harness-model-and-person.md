# Completed work only, with harness, model and person

Issue: PROJ-661 · Brief: `01-completed-work-only-with-harness-model-and-person` (`impbrf_01a24dbae56677bd8b449bcd1bd3487e`)

## Summary

Narrowed the Home Recently completed card and its backend projection to organization-wide executions whose derived outcome is `completed`, removed the outcome badge and `cancelledBeforeStart` count, and added resolved harness, model and person metadata (omitting any unresolvable piece instead of showing raw IDs).

## Changes

- **Delivery repository & service (`apps/api/src/modules/delivery/delivery.report-repository.ts`, `delivery.report-service.ts`)**:
  - Updated `listRecentFinishedExecutions` to query tenant-wide completed candidates (`status = 'completed'`, or `status in ['failed', 'interrupted', 'quota-exhausted']` with a final report whose `result = 'completed'`), excluding `canceled` and `killed` executions so the fetch window of 40 is not exhausted by non-completed rows.
  - Removed the `readableProjectIds` filter from `listRecentFinishedWork` and `listRecentFinishedExecutions` while keeping the `tenantId` filter.
  - Selected `canonicalModelKey`, `rawModelIdentifier`, `run.createdByUserId`, `assignedIssue.assigneeUserId` and `run.issue.assigneeUserId`.
- **Home dashboard recent-work projection & service (`apps/api/src/modules/home-dashboard/home-dashboard.recent-work.ts`, `home-dashboard.service.ts`)**:
  - Filtered `buildRecentWork` to rows whose derived outcome is `completed` (excluding partial, failed, cancelled, killed and OOM executions) and removed `cancelledBeforeStart`, `outcome`, `outcomeDetail` and `worker`.
  - Added `selectCompletedRecentWork` and `personUserIdOf` (Run `createdByUserId`, falling back to `assignedIssue.assigneeUserId`, then `run.issue.assigneeUserId`).
  - Resolved `harness { key, name }` and `model { key, name }` from the AI catalog (`listHarnesses`, `listModels`) with effort suffix stripping (`splitEffortSuffix`) and brand manifest fallback for known harnesses/families, omitting unrecognized IDs (`null`).
  - Resolved `person { userId, name, avatar } | null` via `providers.identity.createHostPlatformClient().users.retrieve({ id })` only for unique users in the selected rows, omitting unresolved users.
  - Stopped passing `readableProjectIds` to `listRecentFinishedWork` in `retrieveHomeDashboard`.
- **SDK contract (`sdk/src/home-dashboard.ts`, `sdk/src/resources/home-dashboard.test.ts`)**:
  - Removed `HOME_RECENT_WORK_OUTCOMES`, `outcome`, `outcomeDetail`, `worker` and `recentWork.cancelledBeforeStart` after confirming no other readers exist in the repository.
  - Added `harness`, `model` and `person` schemas to `homeRecentWorkSchema`.
- **Web UI (`src/features/home/home-dashboard.tsx`, `src/app/(app)/_components/home-data.tsx`)**:
  - Removed `Badge`, `OUTCOME_TONES`, `outcomeLabel` and the `cancelledBeforeStart` counter from `RecentWork`.
  - Replaced the `worker` line with `RecentWorkMeta` rendering the harness icon and name (`AiBrandIcon`), model icon and name (`AiBrandIcon`), person avatar and name (`Avatar` / `AvatarImage` / `AvatarFallback`), and changed path count, omitting null pieces and showing no effort.
  - Updated the empty fallback in `src/app/(app)/_components/home-data.tsx` to `{ items: [] }`.
- **Tests**:
  - Updated `apps/api/src/modules/home-dashboard/home-dashboard.recent-work.test.ts`, `apps/api/src/modules/home-dashboard/home-dashboard.service.test.ts`, `apps/api/src/modules/delivery/__tests__/delivery.report-repository.test.ts`, `src/features/home/home-dashboard.test.tsx`, and `sdk/src/resources/home-dashboard.test.ts`.

## Changed files

- `apps/api/src/modules/delivery/delivery.report-repository.ts`
- `apps/api/src/modules/delivery/delivery.report-service.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.report-repository.test.ts`
- `apps/api/src/modules/home-dashboard/home-dashboard.recent-work.ts`
- `apps/api/src/modules/home-dashboard/home-dashboard.recent-work.test.ts`
- `apps/api/src/modules/home-dashboard/home-dashboard.service.ts`
- `apps/api/src/modules/home-dashboard/home-dashboard.service.test.ts`
- `sdk/src/home-dashboard.ts`
- `sdk/src/resources/home-dashboard.test.ts`
- `src/app/(app)/_components/home-data.tsx`
- `src/features/home/home-dashboard.tsx`
- `src/features/home/home-dashboard.test.tsx`
- `plans/home-recently-completed/reports/01-completed-work-only-with-harness-model-and-person.md`

## Verification

| Check | Command | Result | Status |
| --- | --- | --- | --- |
| Prisma client generate (worktree setup) | `NODE_OPTIONS="--max-old-space-size=512" pnpm --filter @876/projects-api generate` | Passed (Prisma Client 7.9.1 generated) | observed |
| Scoped API tests | `NODE_OPTIONS="--max-old-space-size=512" pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts --maxWorkers=1 src/modules/home-dashboard src/modules/delivery/__tests__/delivery.report-repository.test.ts` | Passed (3 test files, 18 tests) | observed |
| Scoped Web tests | `NODE_OPTIONS="--max-old-space-size=512" pnpm exec vitest run --config vitest.config.ts --maxWorkers=1 src/features/home/home-dashboard.test.tsx` | Passed (1 test file, 9 tests) | observed |
| Scoped SDK tests | `NODE_OPTIONS="--max-old-space-size=512" pnpm --filter @876/projects exec vitest run --maxWorkers=1 src/resources/home-dashboard.test.ts` | Passed (1 test file, 2 tests) | observed |
| ESLint on changed web/SDK files | `NODE_OPTIONS="--max-old-space-size=512" pnpm exec eslint src/features/home/home-dashboard.tsx src/features/home/home-dashboard.test.tsx "src/app/(app)/_components/home-data.tsx" sdk/src/home-dashboard.ts sdk/src/resources/home-dashboard.test.ts` | Passed (0 errors; 1 pre-existing warning on untouched line 574 of `home-dashboard.tsx`) | observed |
| ESLint on changed API files | `NODE_OPTIONS="--max-old-space-size=512" pnpm --filter @876/projects-api exec eslint --config eslint.config.mjs src/modules/home-dashboard/home-dashboard.recent-work.ts src/modules/home-dashboard/home-dashboard.recent-work.test.ts src/modules/home-dashboard/home-dashboard.service.ts src/modules/home-dashboard/home-dashboard.service.test.ts src/modules/delivery/delivery.report-repository.ts src/modules/delivery/delivery.report-service.ts src/modules/delivery/__tests__/delivery.report-repository.test.ts` | Passed (0 errors, 0 warnings) | observed |
| Docs check (`docs.check`) | `projects_workflow(name: "docs.check", input: { project: "PROJ", paths: [...] })` | Denied: `project is outside the authorized scope` (`projects_context` predicted no docs requirements for these paths) | could-not-run-here |
| Full test suite / repo-wide typecheck | — | Intentionally omitted per Brief instructions | not-run |

## Deviations

- **Display limit constant**: The Brief behaviour table described the cap as "the newest 5 (the existing display limit)", whereas the existing code in both `apps/api/src/modules/home-dashboard/home-dashboard.service.ts` and `src/features/home/home-dashboard.tsx` defines `RECENT_WORK_LIMIT = 6`. Kept `RECENT_WORK_LIMIT = 6` to preserve the existing display limit and avoid touching the line adjacent to `PROJECT_LIMIT` (being edited by another worker); `home-dashboard.recent-work.test.ts` verifies capping to 5 via `buildRecentWork(rows, 5, ...)`.
- **Adjacent fallback and SDK test updates**: Also updated `src/app/(app)/_components/home-data.tsx` (removing `cancelledBeforeStart: 0` from the empty fallback) and `sdk/src/resources/home-dashboard.test.ts` (removing `cancelledBeforeStart: 0` from fixtures) to stay consistent with the updated `homeDashboardSchema`.

## Known limitations

- Person resolution calls `providers.identity.createHostPlatformClient().users.retrieve({ id })` for each unique user among the displayed recent-work rows (bounded to at most `RECENT_WORK_LIMIT` parallel lookups); if identity lookup fails or returns no display name/email, `person` is omitted (`null`).
- `docs.check` could not run with this delegated worker credential (`project is outside the authorized scope`); orchestrator should run `docs.check` if needed before merging.
- Worktree changes are left uncommitted on branch `feat/home-recently-completed` as instructed.
