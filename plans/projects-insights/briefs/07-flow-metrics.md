# Add cycle time, lead time, reopened and scope change metrics

Issue: PROJ-316 · Plan: Projects statistics and insights, Phase 7 · Worker: Gemini Neon high (agy1-3-neon)

## Objective

Projects can answer how long work takes and how scope moves, from history it already records. These metrics feed the project and Goal overviews and the reports.

## Where you work

Alone, or beside Phase 8 (Goal and Issue overviews), which edits only web pages. You edit `sdk/src/metrics/**` and `apps/api/src/modules/statistics/**`.

Earlier phases are merged into this branch:
- metrics are in `@876/projects/metrics` (`sdk/src/metrics/`), with the registry in `sdk/src/metrics/registry/`, the server module in `apps/api/src/modules/statistics/` and the SDK resource `projects.metrics`;
- insight components are in `src/design-system/insights/`;
- My Work has `assigned`, `created` and `agentWork` sections.

Read the earlier phase reports in `plans/projects-insights/reports/` only for exact names; the code is the source of truth.

## Facts you need (verified 2026-12-04 unless marked)

- `Issue` (`apps/api/prisma/schema/issue.prisma`): `createdAt`, `startedAt?`, `completedAt?`, `canceledAt?` (Unix seconds, BigInt), `projectId?`, `goalId?`, `teamId?`, `assigneeUserId?`, `deletedAt?`.
- `IssueEvent` (`issue.prisma:145`): `issueId`, `type`, `fromValue`, `toValue`, `createdAt`, indexed on `(issueId, createdAt)`. Types written in `apps/api/src/modules/issues/issues.service.ts` around lines 1510–1640:
  - `status-changed` (from and to are workflow state keys);
  - `closed` (when the target state's category is completed);
  - `reopened` (completed or canceled to an open category);
  - `assigned`, `unassigned`, `project-changed`, `goal-changed`, `priority-changed`.
- Workflow categories come from `listWorkflowStates(organizationId)` in `apps/api/src/modules/work-structure`.
- Units: `duration` values are seconds as integer strings; `percent` is basis points.

## Requirements

1. Register these (all flow metrics with dateField `completed-at` unless stated; default period `last-30-days`; granularities week and month; comparison on; scopes organization, project, goal, team, user):

   | Key | Unit | Calculation | Direction |
   | --- | --- | --- | --- |
   | `issue-cycle-time` | duration | Median of `completedAt - startedAt` for Issues completed in the window with both set. Breakdown `percentile` with keys `p50` and `p85`. | down-is-good |
   | `issue-lead-time` | duration | Median of `completedAt - createdAt`; same breakdown. | down-is-good |
   | `issues-reopened` | count, dateField `reopened-at` | Distinct Issues with a `reopened` event in the window. | down-is-good |
   | `issue-reopen-rate` | percent | Issues reopened in the window ÷ Issues completed in the window, in basis points. `unavailable` with `metrics/nothing-to-measure` when none completed. | down-is-good |
   | `scope-added` | count, dateField `added-at`, scopes project and goal | Issues created in the scope, plus Issues moved into it (`project-changed` or `goal-changed` with `toValue` equal to the scope id), in the window. | neutral |
   | `scope-removed` | count, dateField `removed-at`, scopes project and goal | Issues canceled in the scope plus Issues moved out (`fromValue` equal to the scope id), in the window. | neutral |
   | `time-in-status` | duration, snapshot over the window, scopes organization, project, team | Average seconds Issues completed in the window spent in each workflow category, from consecutive `status-changed` events. Breakdown `status-category`. | neutral |

2. Calculate in SQL (`percentile_cont` in `$queryRaw`, scoped by tenant and the access scope as the existing runners do). Never load Issues into memory to compute medians.
3. Find the tenant's earliest `IssueEvent.createdAt`. A window that starts before it returns `unavailable` with code `metrics/no-history` and the message "History starts on <date>". Series buckets before it are left out, not zero.
4. Tests:
   - a fixture of Issues and events for each metric (medians, p85, reopen rate with zero completions, a move into and out of a project, a window before history);
   - each new definition parses in the registry test.

## Constraints

- Work only in `/root/wt/projects-insights` (branch `feat/projects-insights`; `node_modules` are linked from `/root/projects/876-projects`). If a phase running beside you is named under "Where you work", don't touch its files.
- Before any command, set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`. No `prisma migrate`, `prisma db` or `*-db` test configs.
- Don't edit: `src/features/{fleet,agents,delivery}/**`, `src/app/api/delivery/**`, `apps/api/src/modules/{delivery,agent-sessions,execution-requests}/**`, `apps/api/prisma/**`, `src/design-system/theme/tokens.css`, `sdk/src/resources/{machines,delivery}.ts`, unless this Brief says otherwise. Another orchestrator's fleet work owns them.
- Pre-launch: no compatibility aliases, re-exports, old routes or version fields. Replace and delete.
- No raw colours (a test enforces it). Reuse `src/design-system/insights/` and the dashboard charts.
- Heavy commands only through `eight76 heavy` (for example `eight76 heavy --class check -- pnpm --filter @876/projects typecheck`). Run vitest by path with `--maxWorkers=1`, never the whole suite.
- Don't commit, push, switch branches, stash or reset. The orchestrator reviews and commits.
- If your quota is running out, stop, write the report with what is done and what remains, and leave the tree compiling.

## Out of scope

Charts and pages (Phase 8 and the reports use these), new history tables, snapshots.

## Verification

Report the real output of each:

- `pnpm --filter @876/projects typecheck`
- `pnpm --filter @876/projects-api typecheck`
- the statistics and metrics test files by path

## Deliverables

Write `plans/projects-insights/reports/07-flow-metrics.md` (Summary, Changes, Changed files, Verification table, Deviations, Known limitations).
