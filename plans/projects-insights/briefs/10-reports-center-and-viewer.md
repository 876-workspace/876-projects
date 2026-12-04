# Build the Reports Center and the report viewer

Issue: PROJ-321 · Plan: Projects statistics and insights, Phase 10 · Worker: Gemini Neon high (agy1-3-neon)

## Objective

`/reports` becomes a directory of every analytical report, grouped by category, searchable, with a standard viewer: period, filters, columns, grouping, totals, chart or table, comparison and CSV export.

## Where you work

Alone, after Phase 9.

Earlier phases are merged into this branch:
- metrics are in `@876/projects/metrics` (`sdk/src/metrics/`), with the registry in `sdk/src/metrics/registry/`, the server module in `apps/api/src/modules/statistics/` and the SDK resource `projects.metrics`;
- insight components are in `src/design-system/insights/`;
- My Work has `assigned`, `created` and `agentWork` sections.

Read the earlier phase reports in `plans/projects-insights/reports/` only for exact names; the code is the source of truth.

Phase 9 added `@876/projects/reports` (definitions, query, result), the run, export and definitions endpoints, and `projects.reports.{definitions,run,exportUrl}` in the SDK (check exact names in its report).

## Facts you need (verified 2026-12-04 unless marked)

- **876 UI to port the behaviour from** (presentation only; read the code, then write it with the Projects design system): `/root/projects/876/packages/ui/src/reports/` (`reports-center.tsx`, `report-viewer.tsx`, `customize-report.tsx`, `reports-center-skeleton.tsx`).
- **Projects pages today:** `src/app/(app)/reports/page.tsx` (index) and `src/app/(app)/reports/{work,time,budget-variance,workload,delivery,ai-delivery,deployed,runs}/`. Components are in `src/features/reports/components/` (`report-period-nav.tsx`, `csv-export-link.tsx`, `report-links.tsx`, `report-breadcrumb.tsx`, `dashboard-kpi-strip.tsx`, the `*-table.tsx` files).
- **Design system:** `src/design-system/data/data-table.tsx`, `view-heading.tsx`, `resource-toolbar.tsx`, `src/design-system/overlays/*` (sheet, dialog), the charts in `src/design-system/data/dashboard-charts/`, and `src/design-system/insights/`.
- **Naming (Decision D10):** "Reports" means analytical reports. Agent artifacts are "Execution reports" and stay in Delivery. Check navigation labels in `src/design-system/navigation/destinations.ts`.

## Requirements

1. **Reports Center** at `/reports`:
   - categories: Work, Projects and Goals, Time and budget, AI delivery, Engineering;
   - a search box;
   - each report shows its name and a one-line description;
   - a Pinned group at the top is left empty until Phase 11 (render nothing when empty);
   - only reports available to the caller appear (from the definitions endpoint).
2. **Report viewer** at `/reports/[key]`, one generic page driven by the definition. Delete the per-report pages and components that the viewer replaces, keeping any that render something the viewer can't (say which in the report).
   - Toolbar: period (relative periods and a custom range), scope (project, goal or team picker where the definition allows), filters from the definition, a Columns menu, Group by, and Compare with the previous period.
   - Body: a headline row of the report's reconciled metrics, then a chart where `capabilities.chart`, then a `DataTable` with totals and subtotals.
   - Export CSV through the export endpoint.
   - Drill-down links to the records (Issue, Project, execution).
   - The URL holds every choice so a link reproduces the view.
3. **States:** loading skeleton, empty ("No Issues match these filters"), error with retry, unavailable (module off or no permission) with the reason.
4. **Phone:** the toolbar collapses into a Filters sheet; tables scroll horizontally inside their card with the first column fixed.
5. **Navigation:** the sidebar "Reports" item goes to the Center; execution report links in Delivery are labelled "Execution reports".
6. **Tests:**
   - the Center groups and filters by search and hides unavailable reports;
   - the viewer builds the run request from URL state, renders totals, exports with the same query, and shows each state.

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

Saving and pinning (Phase 11), scheduling, the Delivery report library.

## Verification

Report the real output of each:

- web `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- `npx vitest run src/features/reports "src/app/(app)/reports" --maxWorkers=1`
- `npx eslint src/features/reports "src/app/(app)/reports"`

## Deliverables

Write `plans/projects-insights/reports/10-reports-center-and-viewer.md` (Summary, Changes, Changed files, Verification table, Deviations, Known limitations).

## Checks (2026-12-04)

Don't run typecheck, lint or `eight76 heavy`, because the orchestrator runs those on hostbox. You may run your own test files directly with `node_modules/.bin/vitest run <path>`. Don't commit.
