# Project overview insights remainder

Issue: PROJ-307 · Plan: Projects statistics and insights, Phase 5 child Brief · Worker: claude3 Sonnet high

## Objective

Finish the Project overview from Brief 05. A Codex worker did part of it and stopped when its quota ran out; its uncommitted changes are in the working tree. Read `briefs/05-project-overview-insights.md` (the full requirements) and `reports/05-project-overview-insights.md` (what is done), then do only what is left.

## Where you work

Only in `/root/wt/projects-insights` (branch `feat/projects-insights`). Uncommitted Phase 5 changes are in `src/features/projects/overview/{progress-panel,resources-panel,readiness-panel,project-overview}.tsx`, `project-overview.test.tsx`, and `src/design-system/insights/{insight-breakdown.tsx,insights.test.tsx}`. Keep and build on them. Do not commit, push, stash or reset.

## Already done (verify, don't redo)

Progress tile with `InsightProgress` and breakdown, canceled line, estimate plural fix; zero-summary delivery groups; scope chart legend, endpoint dates and y scale; readiness tile; resource pin dialog (editors only, Link and Projects record tabs); updates moved below active work; breakdown segment selection callback.

## Left to do (Brief 05 requirement numbers)

1. **Loader (1):** one metric batch for the project scope in `project-detail-data.tsx` with the eight metrics listed in Brief 05. A failed batch never breaks the page.
2. **Headline grid (3):** Open, In progress, Blocked, Overdue, Completed in 30 days with change. Each links to the Issues list filtered to the project and matching view. Unavailable shows the unavailable state, never 0.
3. **Scope chart tile (4):** the chart sits in a `wide` `InsightTile` titled "Scope and completed, last 30 days", with the explanatory sentence deleted. Move it and the delivery row out of the progress panel.
4. **Needs attention (6):** `InsightList` with links, empty copy "Nothing needs attention."
5. **Active work (7):** key, title, assignee or agent; cap at 5 with "See all N".
6. **Layout order (10):** left column progress, headline grid, scope chart, needs attention, active work, delivery row, updates; right column resources, readiness, activity; one column on phones in that order.
7. **Tests (11)** for all of the above.

## Decision: metric totals match the Issues list (orchestrator, 2026-12-04)

The headline tiles link to the Issues list, so their numbers must match it. You may edit `apps/api/src/modules/statistics/statistics.repository.ts` and its test for this only:

- **Archived Issues:** every Issue metric excludes archived Issues (`i.archived_at IS NULL`), as the Issues list does by default (`apps/api/src/modules/issues/issue-filter-query.ts:435`).
- **Blocked:** `issues-blocked` also counts an open Issue whose dependency predecessor is open, the same rule the Issues list "blocked" filter uses. Find that rule in `apps/api/src/modules/issues/` (search for the blocked filter and dependency) and mirror it in SQL. Update the `inclusion` text in `sdk/src/metrics/registry/issues.ts` for both changes; that is the only SDK edit allowed.
- **Estimate drill-down:** leave the estimate line without a drill-down. Say so in the report.

## Constraints

Same as Brief 05, except the two statistics files and the one registry file named above. No raw colours. Heavy commands only through `eight76 heavy`; vitest by path with `--maxWorkers=1`. The linked `node_modules` lack `@876/projects/metrics`; use a temporary vitest config that aliases it to `sdk/src/metrics/index.ts`, and delete it afterwards.

## Verification

Report real output for:

- `npx vitest run src/features/projects/overview src/design-system/insights --maxWorkers=1` (with the alias config)
- `npx vitest run src/modules/statistics --maxWorkers=1` in `apps/api`
- `npx eslint` on every file you changed
- web `tsc` if memory allows; if it is killed, type-check the changed files one by one and say so

## Deliverables

Rewrite `plans/projects-insights/reports/05-project-overview-insights.md` to cover the whole phase (Summary, Changes, Changed files, Verification table, Deviations, Known limitations, before-and-after layout per breakpoint). Then call `execution.report` and `projects_session end`.
