# Build the report contract and one run and export endpoint

Issue: PROJ-320 · Plan: Projects statistics and insights, Phase 9 · Worker: Gemini Neon high (agy1-3-neon)

## Objective

Projects reports follow the 876 report standard: definitions in code, one run endpoint, one CSV export, and the same calculations as the metrics. The existing reports move onto it, and their per-report endpoints are deleted.

## Where you work

Alone (it changes the reports API, SDK and the reports pages' loaders).

Earlier phases are merged into this branch:
- metrics are in `@876/projects/metrics` (`sdk/src/metrics/`), with the registry in `sdk/src/metrics/registry/`, the server module in `apps/api/src/modules/statistics/` and the SDK resource `projects.metrics`;
- insight components are in `src/design-system/insights/`;
- My Work has `assigned`, `created` and `agentWork` sections.

Read the earlier phase reports in `plans/projects-insights/reports/` only for exact names; the code is the source of truth.

## Facts you need (verified 2026-12-04 unless marked)

- **876 contract to port** (copy, never import): `/root/projects/876/packages/core/src/reports/` — `definition.ts` (`defineReport`, columns, filters, sort, capabilities), `query.ts`, `result.ts`, `registry.ts`, `csv.ts`, `url.ts`, with tests. Period helpers are already in `sdk/src/metrics/periods.ts`; reuse them.
- **Existing Projects reports:** routes in `apps/api/src/modules/reports/reports.routes.ts`:
  - `/reports/work`, `/reports/health`, `/reports/time`, `/reports/budget-variance`, `/reports/workload`, `/reports/delivery`;
  - `/reports/ai-delivery/{results,overview,usage/:dimension,orchestration,retries}`.

  Services are in `reports.service.ts` (`getWorkReport` line 326, `getHealthReport` 392, `getTimeReport` 483, `getBudgetVarianceReport` 575, `getWorkloadReport` 664, and the AI functions 74–325), plus `delivery-report.service.ts`, `reports.ai-repository.ts` and `reports.repository.ts`. SDK: `sdk/src/resources/reports.ts` (one method per report, with CSV variants). Web pages: `src/app/(app)/reports/{work,time,budget-variance,workload,delivery,ai-delivery,deployed,runs}/`, with loaders in `src/features/reports/components/*-data.tsx`.
- **In-browser metric building to delete:** `src/features/reports/dashboard-metrics.ts` (`buildCountRankedMetric`, `buildTrendMetric` and others), used by the report data components.
- **Capacity** routes (`/capacity`) are settings, not reports. Leave them.
- **Defects reported by a code review on 2026-12-04, to confirm or reject with file and line evidence:**
  - the work report takes a date range but may not apply it;
  - health progress counts closed rather than completed (canceled counted as done);
  - workload returns 0 planned minutes because estimates are points (should be unavailable);
  - budget variance fetches billing per project (N+1).

## Requirements

1. **Contract:** add `sdk/src/reports/` (definition, query, result, registry, csv, url) and export it as `@876/projects/reports`. Scopes match metrics (organization, project, goal, team, user). Each definition declares:
   - `key`, `name`, `category`;
   - `grain` (one row per Issue, time entry, Project, execution and so on);
   - `dateField`, `lifecycle` (what is included, in words);
   - columns, filters, default sort, `capabilities` (`export`, `chart`, `save`);
   - `permission`, `requires.modules`, and the metric keys whose totals it reconciles with.
2. **Registry** `sdk/src/reports/registry/` with these definitions:

   | Key | Grain |
   | --- | --- |
   | `issue-summary` | one row per workflow category × type × priority |
   | `issue-details` | one row per Issue |
   | `issue-aging` | one row per age bucket |
   | `blocked-issues` | one row per blocked Issue, with its blockers |
   | `overdue-issues` | one row per Issue |
   | `project-health` | one row per Project (replaces health) |
   | `project-progress` | one row per Project |
   | `goal-progress` | one row per Goal |
   | `scope-changes` | one row per Issue moved in or out, from Phase 7 events |
   | `issue-cycle-time` | one row per completed Issue, with cycle and lead time |
   | `time-summary`, `time-details` | replaces time |
   | `budget-variance` | one row per Project |
   | `workload` | one row per person: assigned open Issues, estimate points, logged time; planned minutes is `unavailable` when estimates are points |
   | `delivery` | replaces delivery |
   | `execution-summary` | one row per outcome |
   | `execution-details` | one row per execution |
   | `execution-retries` | one row per Issue with more than one execution |
   | `model-usage`, `harness-usage`, `provider-usage`, `route-usage` | replaces AI usage by dimension |
   | `orchestration` | replaces AI orchestration |
3. **Server:** `POST /v1/organizations/:organizationId/reports/run` (body: key, scope, period, filters, columns, sort, group, limit, cursor) and `GET .../reports/export` (same query as URL parameters, returns CSV). `GET .../reports/definitions` lists the definitions available to the caller. Executors live in `apps/api/src/modules/reports/executors/`, one per report.
   - Reuse the existing calculations where they are correct.
   - Each executor whose total matches a metric must call the same repository function as that metric runner in `apps/api/src/modules/statistics/`. Move shared queries into `apps/api/src/modules/statistics/datasets/` and import them from both.
   - Access is the same as metrics: project scope readable, module enabled, permission held.
4. **Fix** each confirmed defect from the list above, and say in the report which were real.
5. **Delete** the old per-report routes, controller functions, SDK methods and their tests. Move every report page's loader to `projects.reports.run`. Delete `src/features/reports/dashboard-metrics.ts`; report pages that showed KPI strips now call `projects.metrics.query` for those numbers.
6. **Tests:**
   - contract: definitions parse; a query is validated against its definition (unknown column or filter refused);
   - each executor against fixtures;
   - reconciliation: `issues-completed` for a window equals the `issue-details` row count with the completed filter, and `project-progress` totals equal `project-scope` and `project-completion`;
   - CSV output for one report.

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

The Reports Center layout and viewer UI (Phase 10), saved and pinned reports (Phase 11). Pages keep their current layout in this phase and only change data source.

## Verification

Report the real output of each:

- `pnpm --filter @876/projects typecheck`
- `pnpm --filter @876/projects-api typecheck`
- web `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- the reports and statistics test files in `sdk/`, `apps/api/` and `src/features/reports` by path

## Deliverables

Write `plans/projects-insights/reports/09-report-contract-and-run-endpoint.md` (Summary, Changes, Changed files, Verification table, Deviations, Known limitations). Start the report with the defect table: each reported defect, confirmed or not, with evidence.

## Continuation (2026-12-04)

An earlier worker ran out of quota partway through this Brief, and its partial changes are already in the working tree. Read them, keep what is right, and finish the Brief. This replaces the Brief's verification rules: don't run typecheck, lint or `eight76 heavy`, because the orchestrator runs those on hostbox. You may run your own test files directly with `node_modules/.bin/vitest run <path>`. Don't commit.
