# Project overview insights

## Summary

The Project overview is rebuilt on insight tiles. It has a progress tile, a headline grid backed by one metric batch, a scope chart tile, a linked needs-attention list, a capped active-work list, a delivery row, an editor-only resource dialog and a readiness tile. Metric totals now match the Issues list. Verification results are in the table below.

## Changes

- Loader: `project-detail-data.tsx` requests one batch for the project scope (`issues-open`, `issues-in-progress`, `issues-blocked`, `issues-overdue`, `issues-unassigned`, `issues-completed` last 30 days compared with the previous period, `executions-running`, `executions-failed` last 30 days). A failed batch becomes `{ status: 'error' }` and never breaks the page. `blockedIssues` is removed from the props; active work now carries an assignee (member name, or "Agent" when a live claim holds the Issue).
- Headline grid (`headline-grid.tsx`): Open, In progress, Blocked (warning when above 0), Overdue (negative when above 0) and Completed in 30 days with its change. Each links to `/issues` filtered to the Project and view (`projectIssuesHref` in `overview-model.ts`). An unavailable metric or failed batch shows the unavailable state, never 0. The Issues list gains an "In progress issues" status view so the In progress link matches.
- Scope chart and delivery row moved out of the progress panel into `ScopeChartTile` (wide tile, "Scope and completed, last 30 days", explanatory sentence deleted) and `DeliveryRow`.
- Needs attention is an `InsightList` of linked rows (health, blocked Issues, failed Runs, failed verification) with "Nothing needs attention." when empty, plus the since-last-update deltas. Active work shows key, title and assignee, capped at 5 with "See all N". `InsightList` `seeAllHref` is now optional.
- Statistics: every Issue metric excludes archived Issues; `issues-blocked` also counts the successor of an open dependency predecessor, as the Issues list does. The registry `inclusion` text is updated for both.
- Earlier in this phase: progress tile with segments, canceled line and estimate plural fix; zero-summary delivery groups; chart legend, endpoint dates and y scale; readiness tile; resource pin dialog; breakdown segment callback.

## Changed files

- `src/app/(app)/projects/[projectId]/_components/project-detail-data.tsx`
- `src/app/(app)/issues/(list)/page.tsx`
- `src/features/projects/overview/{headline-grid,progress-panel,resources-panel,readiness-panel,project-overview,overview-model}.ts(x)`, `project-overview.test.tsx`
- `src/design-system/insights/{insight-breakdown,insight-list,insights.test}.tsx`
- `apps/api/src/modules/statistics/statistics.repository.ts` and its test
- `sdk/src/metrics/registry/issues.ts`
- This report.

## Verification

| Check | Result |
| --- | --- |
| `npx vitest run src/features/projects/overview src/design-system/insights "src/app/(app)/projects/[projectId]/_components" --maxWorkers=1` with a temporary alias config (deleted) | 5 files, 59 tests passed. Observed. |
| `npx vitest run src/modules/statistics --maxWorkers=1` in `apps/api` | Not run: cancelled at the coordinator's request; the statistics tests were added but never executed. |
| `npx eslint` on the changed files | Not run: cancelled at the coordinator's request. |
| web `tsc` | Not run: cancelled at the coordinator's request. The loader (`project-detail-data.tsx`, `MetricRequest` typing and `result.data.data`) is untested by type check. |

## Deviations

- The blocked metric and archived-Issue handling were changed in the statistics repository, as the orchestrator's decision allowed.
- `overview.totals.blockedIssues` is still produced by `apps/api` and `sdk/src/types.ts`; those files were out of scope, so its source is not removed.

## Known limitations

- The estimate line has no drill-down: the progress drill-down accepts only completed, started, notStarted and canceled buckets.
- `apps/api/src/db/generated` is untracked in the worktree (not from this change).

## Layout before and after

- Phones: before, updates then progress with all buckets at equal weight, resource forms always open. After, one column: progress, headline grid, scope chart, needs attention, active work, delivery row, updates, then resources, readiness, activity.
- Desktop (lg and up): before, two columns with updates first. After, left column progress, headline grid, scope chart, needs attention, active work, delivery row, updates; right column (20rem) resources, readiness, activity.
