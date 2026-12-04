# Add saved and pinned reports

Issue: PROJ-322 · Plan: Projects statistics and insights, Phase 11 · Worker: Gemini Neon high (agy1-3-neon)

## Objective

People save a customised report under a name, pin reports to the top of the Reports Center, and reopen them later with current data.

## Where you work

Alone, after Phase 10.

Earlier phases are merged into this branch:
- metrics are in `@876/projects/metrics` (`sdk/src/metrics/`), with the registry in `sdk/src/metrics/registry/`, the server module in `apps/api/src/modules/statistics/` and the SDK resource `projects.metrics`;
- insight components are in `src/design-system/insights/`;
- My Work has `assigned`, `created` and `agentWork` sections.

Read the earlier phase reports in `plans/projects-insights/reports/` only for exact names; the code is the source of truth.

## Facts you need (verified 2026-12-04 unless marked)

- **Decision D09:** a saved report is a `SavedView` row with `subjectType = 'report'`.
  - `filters` holds the report query spec: definition key, scope, period, filters, columns, group, sort.
  - `display` holds `{ view: 'table' | 'chart', pinned: boolean }`.
  - No new table, no migration. It is never a stored result.
- **`SavedView`** (`apps/api/prisma/schema/coordination.prisma:80`): `subjectType` (free string, today `issue|project|initiative`), `scopeType` (`tenant|project|initiative|team`), `scopeId`, `name`, `description`, `filters` JSON, `display` JSON, `position`, `visibility` (`personal|shared`), `ownerUserId`.
- Find the saved-views service, routes, SDK resource and their validation by searching for `subjectType` in `apps/api/src/modules/` and `sdk/src/`. The Projects portfolio uses saved views (`src/features/projects/portfolio/projects-portfolio-view.tsx` around line 380).
- **876 behaviour reference:** `/root/projects/876/packages/core/src/reports/saved.ts`, `pins.ts`, and `/root/projects/876/packages/ui/src/reports/save-report-dialog.tsx`.

## Requirements

1. **Contract:** in `sdk/src/reports/saved.ts`, Zod schemas for the report spec and display. The saved-views service accepts `subjectType: 'report'` only with a valid spec whose definition key exists and whose columns and filters the definition allows. Validate on write and on read; a spec that no longer validates opens with a notice and the invalid parts dropped.
2. **API:** use the existing saved-views endpoints with the new subject type. Add a filter for `subjectType=report` if listing doesn't support it. Personal saved reports are visible to their owner; `shared` ones to everyone who can run the report. Owner-only rename and delete.
3. **UI:**
   - a Save button in the viewer opens a dialog (name, description, personal or shared); a saved report shows its name in the viewer header with "Update" and "Save as new";
   - a pin toggle on each report and saved report;
   - the Reports Center gets "Pinned" (yours) and "Saved" (yours and shared) groups;
   - opening a saved report puts its spec in the URL and runs it.
4. **Tests:**
   - validation (bad column refused);
   - visibility (another user can't read a personal one);
   - pin ordering;
   - reopening reruns with current data (mock the run call).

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

Scheduling, email delivery, report sharing links outside the organization.

## Verification

Report the real output of each:

- `pnpm --filter @876/projects typecheck`
- `pnpm --filter @876/projects-api typecheck`
- web `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- the saved-views, reports SDK and reports UI test files by path

## Deliverables

Write `plans/projects-insights/reports/11-saved-and-pinned-reports.md` (Summary, Changes, Changed files, Verification table, Deviations, Known limitations).

## Checks (2026-12-04)

Don't run typecheck, lint or `eight76 heavy`, because the orchestrator runs those on hostbox. You may run your own test files directly with `node_modules/.bin/vitest run <path>`. Don't commit.
