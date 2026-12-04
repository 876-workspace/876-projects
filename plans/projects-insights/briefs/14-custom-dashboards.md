# Build personal dashboards from an insight catalog

Issue: PROJ-313 · Plan: Projects statistics and insights, Phase 14 · Worker: Gemini Neon high (agy1-3-neon)

## Objective

A person builds their own dashboards from a catalog of insights, chooses one as their Home, and adds, removes, reorders and resizes tiles with a scope and period per tile.

## Where you work

Alone.

Earlier phases are merged into this branch:
- metrics are in `@876/projects/metrics` (`sdk/src/metrics/`), with the registry in `sdk/src/metrics/registry/`, the server module in `apps/api/src/modules/statistics/` and the SDK resource `projects.metrics`;
- insight components are in `src/design-system/insights/`;
- My Work has `assigned`, `created` and `agentWork` sections.

Read the earlier phase reports in `plans/projects-insights/reports/` only for exact names; the code is the source of truth.

Phases 7–13 are merged: flow metrics, Goal and Issue overviews, reports, and suggestions.

## Facts you need (verified 2026-12-04 unless marked)

- **Decision D09:** a dashboard is a `SavedView` with `subjectType = 'dashboard'` and `display = { tiles: [{ id, insightKey, scope: { type, id? }, period?, size: 'compact'|'standard'|'wide' }], home: boolean }`. No new table. Find the saved-views service by searching for `subjectType` in `apps/api/src/modules/` and `sdk/src/`.
- **Decision D02:** an insight is a tile a person reads. The insight components are in `src/design-system/insights/`; Home, My Work and the overviews already compose them in code.
- **Home:** `src/app/(app)/_components/home-data.tsx` and `src/features/home/home-dashboard.tsx`. Don't change the agents card or Recently completed.

## Requirements

1. **Insight catalog** in `src/features/insights/catalog.ts`: typed definitions `{ key, name, description, category, scopes, defaultSize, sizes, periods?, render(props) }` for every tile that pages already build. At least these:
   - open Issues, in progress, blocked, overdue, due this week, completed (with change), cycle time, lead time, reopen rate;
   - project progress, scope change, projects at risk;
   - running agents, failed executions;
   - my assigned work (list), unblocks the most work (list), upcoming events (list).

   Each renders through the existing components, reading one metric batch per dashboard per scope (group tiles by scope to batch).
2. **Validation:** `subjectType: 'dashboard'` with a Zod schema in the SDK. Insight keys must exist in the catalog, and a scope must be one the insight declares.
3. **UI:**
   - a Dashboards page (`/dashboards`) listing mine, with New, Duplicate, Rename, Delete and "Use as Home";
   - a dashboard view with an Edit mode: "Add insight" opens a searchable catalog sheet (by category, with a preview); each tile has a menu with size, scope, period, move up, move down and remove; changes save on Done;
   - Home shows the chosen dashboard when one is set, otherwise the default Home;
   - no drag-and-drop (Decision D08).
4. **Tests:** catalog definitions are complete; validation; batching by scope; edit operations; Home falls back to the default.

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

Drag-and-drop, organization-shared dashboards, dashboard sharing links.

## Verification

Report the real output of each:

- `pnpm --filter @876/projects typecheck`
- web `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- the saved-views, insights and Home tests by path

## Deliverables

Write `plans/projects-insights/reports/14-custom-dashboards.md` (Summary, Changes, Changed files, Verification table, Deviations, Known limitations).

## Checks (2026-12-04)

Don't run typecheck, lint or `eight76 heavy`, because the orchestrator runs those on hostbox. You may run your own test files directly with `node_modules/.bin/vitest run <path>`. Don't commit. If your quota runs low, write a partial report first, saying what's done and what's left.

## Continuation (2026-12-04, second worker)

An earlier worker ran out of quota after about 6 minutes, and its partial changes are in the working tree. Keep what is right and finish the Brief.
