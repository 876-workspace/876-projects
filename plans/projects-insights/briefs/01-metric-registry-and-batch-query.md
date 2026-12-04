# Build the Projects metric registry and batch query

Issue: PROJ-305 · Plan: Projects statistics and insights, Phase 1 · Worker: Codex Sol medium

## Objective

Projects gets code-defined metrics and one server endpoint that calculates a batch of them. Nothing in Projects produces metric results today. The web app has copies of the 876 metric contracts that only client code uses.

## Where you work

Only in `/root/wt/projects-insights` (branch `feat/projects-insights`; `node_modules` are linked from the main checkout). Another worker edits `apps/api/src/modules/calendar/**`, `sdk/src/types.ts`, and the My Work files at the same time. Don't touch them.

## Facts you need (verified 2026-12-04)

- Web copies of the 876 contracts: `src/lib/metrics/definition.ts` (`defineMetric`, `metricDefinitionSchema`, units `money|count|percent|duration`, temporal `flow|snapshot|cohort`, scopes `organization|platform`), `src/lib/metrics/result.ts` (`MetricResult`, `metricQueryResponseSchema`, `metricChangeBasisPoints`, `metricChangeTone`), `src/lib/reports/periods.ts` (schemas only, no resolver).
- Their importers: `src/features/reports/dashboard-metrics.ts`, `src/features/reports/components/tabbed-ranked-list-tile.tsx`, `src/features/reports/components/tabbed-trend-tile.tsx`, `src/components/ui/dashboard/charts/model.ts`, `src/design-system/data/dashboard-charts/{grouped-bars,segmented-bar,headline}.tsx`, `metric-results.fixture.ts`, `dashboard-charts.test.tsx`.
- 876 originals, readable on this machine (copy code from them; never import them): `/root/projects/876/packages/core/src/reports/periods.ts` (`resolvePeriod`, `resolveComparison`, `pickGranularity`, `comparisonModeSchema`), `/root/projects/876/packages/core/src/metrics/query.ts` (`metricQuerySchema` max 12, `validateMetricRequest`), `/root/projects/876/packages/core/src/metrics/registry.ts`. A runner example: `/root/projects/876/apps/billing-api/src/modules/metrics/`.
- Value encoding (the charts depend on it, see `formatMetricValue` in `src/components/ui/dashboard/charts/model.ts`): values are integer strings; `percent` is basis points (`"2834"` is 28.34%); `duration` is seconds.
- Module pattern to copy: `apps/api/src/modules/home-dashboard/` (routes use `requireInternalKey` then `attachOrganizationProjectScope()`; controller reads `requestModules(req)`, `actorFromRequest(req, res)`, `getRequestProjectAccessScope(res)`; service returns `ServiceResult`). Mounted in `apps/api/src/http/routes.ts:229` as `router.use('/v1/organizations/:organizationId', createHomeDashboardRouter())`. How the home dashboard restricts Issues for a restricted scope: `home-dashboard.service.ts` lines 60–80 (`readableProjectIds`, `canReadSharedScope`).
- SDK resource pattern: `sdk/src/resources/home-dashboard.ts`, wired in `sdk/src/client.ts:126`. Web client getter pattern: `src/lib/clients/projects.ts:161`. SDK subpath export pattern: `"./project-progress"` in `sdk/package.json:181`. Grep `project-progress` across `sdk/` config files and mirror every place it's listed.
- Project progress: `apps/api/src/modules/projects/project-progress.service.ts` (the function behind `GET /projects/:projectId/progress`) returns `work.total` (non-canceled scope), `work.completed`, `work.countRatio` (null = nothing to measure).
- Data: `Issue` (`apps/api/prisma/schema/issue.prisma`): `tenantId`, `projectId?`, `teamId?`, `goalId?`, `status` (workflow state key), `workflowStateId`, `assigneeUserId?`, `estimate?`, `dueDate?`, `startedAt?`, `completedAt?`, `canceledAt?`, `deletedAt?`, `createdAt`. All timestamps are Unix seconds stored as BigInt. `IssueRelation`: `sourceIssueId`, `targetIssueId`, `type` (`relates-to|duplicates|blocks`), `directed`. `Project.status` (`planned|active|paused|completed|canceled`), `Project.health` (`no-signal|on-track|at-risk|off-track`), `archivedAt`. `Goal.status`, `deletedAt`. `Execution` (`apps/api/prisma/schema/delivery.prisma:520`): `runId`, `assignedIssueId?`, `status` (`queued|running|completed|failed|canceled|quota-exhausted|killed|interrupted`), `startedAt?`, `finishedAt?`. `Run`: `projectId`, `issueId`, `createdByUserId?`.
- Workflow categories: `listWorkflowStates(organizationId)` from `apps/api/src/modules/work-structure/index.js` returns states with `category` in `backlog|unstarted|started|completed|canceled`. Open = backlog, unstarted or started. Never decide by state key or name.
- Resolve the tenant from the organization the same way `apps/api/src/modules/calendar/calendar.service.ts` does (`resolveTenant`).

## Requirements

1. **Move the contracts into the SDK.** Create `sdk/src/metrics/definition.ts`, `result.ts`, `periods.ts`, `query.ts`, `registry.ts` and `index.ts`. Export them as `@876/projects/metrics`. Delete `src/lib/metrics/` and `src/lib/reports/periods.ts` and update every importer to `@876/projects/metrics`. No re-export files. Port `resolvePeriod`, `resolveComparison`, `pickGranularity`, `comparisonModeSchema`, `validateMetricRequest` and the registry, with their tests, adapted as below. Leave out fiscal-year handling if Projects has no fiscal year.
2. **Scopes.** Replace `statisticScopeSchema` with `organization | project | goal | team | user`. Remove the money-and-platform rule. Keep `money` as a unit but register no money metric.
3. **Query shape.** Body: `{ scope: { type: 'organization' } | { type: 'project' | 'goal' | 'team' | 'user', id: string }, metrics: MetricRequest[] }`, 1–12 metrics, with the 876 `MetricRequest` fields (`key`, `window`, `compare`, `granularity`, `breakdown`, `limit`, `filters`). Each result is `metricResultSchema` (ok or unavailable), returned in request order inside `{ object: 'list', data }`.
4. **Registry** in `sdk/src/metrics/registry/` (one file per category: `issues.ts`, `projects.ts`, `goals.ts`, `executions.ts`, plus `index.ts` exporting `projectsMetricRegistry`). Each definition sets `owner: 'projects'`, a plain `description`, an exact `inclusion` sentence, `permission`, `requires.modules`, and `drilldown` left out until reports exist. Register these:

   | Key | Temporal, unit | Scopes | Calculation |
   | --- | --- | --- | --- |
   | `issues-open` | snapshot, count | org, project, goal, team, user | Non-deleted Issues in an open category. Breakdowns `status-category`, `priority`. |
   | `issues-in-progress` | snapshot, count | same | Category `started`. |
   | `issues-blocked` | snapshot, count | same | Open Issues that are the target of a `blocks` relation whose source Issue is open and not deleted. Confirm the direction against the Issue relations code before writing it, and state it in `inclusion`. |
   | `issues-overdue` | snapshot, count | same | Open, `dueDate < now`. |
   | `issues-due-soon` | snapshot, count | same | Open, `now <= dueDate < now + 7 days`. |
   | `issues-unassigned` | snapshot, count | org, project, goal, team | Open, `assigneeUserId` null. |
   | `issues-unestimated` | snapshot, count | org, project, goal, team, user | Open, `estimate` null. |
   | `issues-created` | flow, count, dateField `created-at` | org, project, goal, team, user | Non-deleted Issues created in the window. Granularities day, week, month; default `last-30-days`; comparison on; direction neutral. |
   | `issues-completed` | flow, count, dateField `completed-at` | same | Issues now in a completed category with `completedAt` in the window. Same options; direction up-is-good. |
   | `project-scope` | snapshot, count | project | `work.total` from the project progress service. |
   | `project-completion` | snapshot, percent | project | `work.countRatio` from the project progress service, in basis points. A null ratio returns `unavailable` with code `metrics/nothing-to-measure`. |
   | `projects-active` | snapshot, count | org, team | Non-archived Projects with status `planned` or `active`. Breakdown `status`. |
   | `projects-at-risk` | snapshot, count | org, team | Non-archived, not completed or canceled, health `at-risk` or `off-track`. Breakdown `health`. |
   | `goals-open` | snapshot, count | org, project | Non-deleted Goals with status `open`. |
   | `executions-running` | snapshot, count | org, project, user | Executions with status `queued` or `running`. Breakdown `status`. User scope = the execution's run `createdByUserId`. |
   | `executions-failed` | flow, count, dateField `finished-at` | org, project, user | Executions that finished in the window with `failed`, `killed`, `interrupted` or `quota-exhausted`. `canceled` is not a failure. Breakdown `status`. |

   Scope filters: project = `projectId`; goal = `goalId`; team = `teamId` (for Projects, the team that owns the Project, if that relation exists; otherwise leave team out of the Project metrics' scopes); user = `assigneeUserId` for Issues.
5. **Server module** `apps/api/src/modules/statistics/` with `statistics.routes.ts`, `statistics.controller.ts`, `statistics.service.ts`, `statistics.repository.ts` and one runner file per category. Mount it in `apps/api/src/http/routes.ts` next to the home dashboard. Routes:
   - `GET /v1/organizations/:organizationId/metrics/definitions` returns `{ object: 'list', data }` of the definitions whose `requires.modules` are enabled.
   - `POST /v1/organizations/:organizationId/metrics/query` runs a batch.
   Don't reuse or rename the existing `apps/api/src/modules/metrics/` (internal failure-rate summary).
6. **Calculation rules.**
   - Counts are SQL aggregates (`count`, `groupBy`, or one `$queryRaw` per runner). Never load records to count them in memory.
   - Run the batch's metrics concurrently, and resolve workflow states once per request.
   - Flow series: bucket by the resolved granularity in the request timezone (default `UTC`). The comparison window comes from `resolveComparison`.
   - `computedAt` and `dataAsOf` are now. Snapshots use an `as-of` window of now.
7. **Access.**
   - Refuse a project scope the caller can't read (`projects/forbidden`).
   - For a restricted scope, Issue and Execution queries are limited to readable project IDs plus workspace Issues when `canReadSharedScope` allows.
   - A user scope must equal the session user when the request comes from a session. Copy the check in `apps/api/src/modules/calendar/calendar.controller.ts` around line 268.
   - A metric whose module is off returns `unavailable` with code `metrics/module-disabled`, as does one whose permission is missing (`metrics/forbidden`) when the session principal has a permission list.
   - Unknown keys, a scope the metric doesn't declare, and invalid windows return `unavailable` with code `metrics/invalid-request`. The batch fails as a whole only when the body itself is invalid (400).
8. **SDK and web client.** Add `sdk/src/resources/metrics.ts` with `definitions(organizationId, options?)` and `query(organizationId, body, options?)`, parsed with the response schemas. Wire it as `metrics` in `sdk/src/client.ts` and as a `metrics` getter in `src/lib/clients/projects.ts`.
9. **Tests.**
   - SDK: definition validation, request validation, period resolution, and that every registered definition parses.
   - API service: each runner against mocked repository results, scope refusal, module-disabled, unknown key, an invalid window, and that a runner error becomes `unavailable`, never `"0"`.
   - SDK resource: request path and body.
   Follow the existing test style in `apps/api/src/modules/home-dashboard/*.test.ts`.

## Constraints

- No Prisma schema changes, migrations or `prisma` commands. Don't run database-backed test configs (`*-db`). Before any command, set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`.
- Don't edit: `src/features/fleet/**`, `src/features/agents/**`, `src/features/delivery/**`, `apps/api/src/modules/{delivery,agent-sessions,execution-requests,calendar}/**`, `apps/api/prisma/**`, `sdk/src/types.ts`, `sdk/src/resources/{machines,delivery}.ts`, `src/design-system/theme/tokens.css`. Read the delivery tables only from your own statistics repository.
- Pre-launch: no compatibility aliases, re-exports or version fields.
- Heavy commands only through `eight76 heavy` (for example `eight76 heavy --class check -- pnpm --filter @876/projects typecheck`). Use scoped vitest runs with `--maxWorkers=1`.
- Don't commit, push, switch branches, stash or reset.

## Out of scope

Reports, insight UI, page changes, MCP tools, Console adapter, historical cycle-time metrics.

## Verification

Run and report each with its real output:

- `pnpm --filter @876/projects typecheck`
- `pnpm --filter @876/projects-api typecheck`
- `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json` (web)
- The SDK and API test files you added or changed, run by path
- `npx vitest run src/design-system/data/dashboard-charts --maxWorkers=1`

## Deliverables

Write `plans/projects-insights/reports/01-metric-registry-and-batch-query.md` (Summary, Changes, Changed files, Verification table, Deviations, Known limitations). Include an example request and response for `issues-open` with a project scope, and name any metric whose calculation you had to interpret.
