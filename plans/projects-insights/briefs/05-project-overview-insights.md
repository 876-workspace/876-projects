# Rebuild the project overview cards on insight tiles

Issue: PROJ-307 · Plan: Projects statistics and insights, Phase 5 · Worker: Gemini Neon high (agy1-3-neon)

## Objective

The project overview reads at a glance:

- progress as one bar with "52 of 187 done";
- the status breakdown as one segmented bar;
- the scope chart with a legend;
- needs attention as tiles that link to the records;
- runs, verification and docs collapsed when they are all zero;
- the pin forms behind a button.

Every number comes from the project progress contract or the metric query, and matches its drill-down.

## Where you work

Only in `/root/wt/projects-insights` (branch `feat/projects-insights`; `node_modules` linked). Another worker is changing Home (`src/features/home/**`, `src/app/(app)/_components/home-data.tsx`) and My Work (`src/app/(app)/my-work/**`, `src/features/projects/components/my-work-sections.tsx`) at the same time. Don't touch them.

## What you build on (done in earlier phases)

- **Metrics:** `projects.metrics.query(organizationId, { scope: { type: 'project', id }, metrics: [{ key }] })` from `src/lib/clients/projects.ts`. Keys for a project scope: `issues-open`, `issues-in-progress`, `issues-blocked`, `issues-overdue`, `issues-due-soon`, `issues-unassigned`, `issues-unestimated`, `issues-created`, `issues-completed` (flow, last 30 days with comparison), `project-scope`, `project-completion`, `goals-open`, `executions-running`, `executions-failed`. Each result is ok or `unavailable` (with a code). Contracts are in `@876/projects/metrics`. Read `plans/projects-insights/reports/01-metric-registry-and-batch-query.md` only for the exact request and response example.
- **Insight components** in `src/design-system/insights/`:
  - `InsightTile` (title, description, period, action, size, state);
  - `InsightValue` (value, context, change, tone);
  - `InsightGrid`;
  - `InsightProgress` (completed, total, segments);
  - `InsightBreakdown`;
  - `InsightList`;
  - `InsightZeroSummary`;
  - `metricInsight(result, options)`, which maps a metric result to tile state and value.

  Their one-line props are in `plans/projects-insights/reports/03-insight-tiles.md`.
- **Progress contract** (`sdk/src/project-progress.ts`): `work { total, completed, started, notStarted, canceled, countRatio, estimate { total, completed, unestimated, ratio } }`, `runs { active, completed, failed }`, `verification {...}`, `documentation { current, pending }`, a drill-down per bucket, and `history.points[] { date, scope, completed }`.

## Current code (verified 2026-12-04)

- Page loader: `src/app/(app)/projects/[projectId]/_components/project-detail-data.tsx` builds the props for `ProjectOverview` (`src/features/projects/overview/project-overview.tsx`). It passes `overview.totals.blockedIssues`.
- `project-overview.tsx`:
  - left column: `UpdatesPanel`, an "All updates" link, `ProgressPanel`, `AttentionPanel` (line 72; a list of sentences), and an "Active work" list;
  - right column: `ResourcesPanel`, `ReadinessPanel`, `ActivityList`.
- `progress-panel.tsx`:
  - `DrilldownDialog` (keep it);
  - `Count` buttons for every bucket, including runs, verification and docs in a three-column grid, all at equal weight;
  - the estimate line "N Issues unestimated" (wrong plural);
  - `WorkGraph` (line 156): a 240×56 SVG with no axes or legend, explained by a sentence ("Dashed line is scope, solid line is completed").
- `resources-panel.tsx` lines 171–260: two always-open forms (Link URL plus Title plus Pin link; Record type plus Record ID plus Pin record).
- `readiness-panel.tsx`: a checklist with "Complete Project anyway".

## Requirements

1. **Loader.** In `project-detail-data.tsx`, request one metric batch for the project scope alongside the existing calls:
   - `issues-open`, `issues-in-progress`, `issues-blocked`, `issues-overdue`, `issues-unassigned`, `issues-completed` (last 30 days, compare previous period), `executions-running`, `executions-failed` (last 30 days).

   A failed batch must not break the page; pass the results (or the error) down. Remove `overview.totals.blockedIssues` from the props if `issues-blocked` replaces it, and remove its source if nothing else uses it.
2. **Progress tile** (replaces the top of `ProgressPanel`):
   - `InsightProgress` with completed and total from `progress.work`, and segments for completed, in progress (`started`) and not started;
   - "Canceled N" as a muted line under it;
   - the estimate line "Estimated: 40% of points done · 12 Issues have no estimate", with the plural fixed;
   - each segment and line opens the existing `DrilldownDialog`.
3. **Headline grid** (`InsightGrid`, compact tiles):
   - Open, In progress, Blocked (warning tone when > 0), Overdue (negative when > 0), and Completed in 30 days with its change;
   - each links to the Issues list filtered to the project and view (use the existing `/issues` query parameters; check the Issues list page for the names);
   - unavailable results show the unavailable state, never 0.
4. **Scope chart:**
   - replace `WorkGraph` with the design-system `Trend` (`src/design-system/data/dashboard-charts/trend.tsx`) if it takes two series; otherwise keep the SVG but add a visible legend (Scope dashed, Completed solid), y-axis max and min labels, and the first and last dates;
   - delete the explanatory sentence;
   - the chart sits in a `wide` `InsightTile` titled "Scope and completed, last 30 days".
5. **Delivery row:**
   - runs (active, completed, failed), verification (verified, pending, failed) and docs (current, pending) become three compact tiles;
   - a group whose values are all zero renders `InsightZeroSummary` ("No runs yet", "No verification yet", "No docs tracked");
   - each non-zero count opens the drill-down.
6. **Needs attention:** an `InsightList` of the items `AttentionPanel` computes today, each with a link. Blocked Issues link to the blocked view, failed runs to the runs drill-down, health to the updates. Empty: "Nothing needs attention."
7. **Active work:** keep the list; show key, title and assignee or agent; cap at 5 with "See all N".
8. **Resources:** show pinned resources as a compact list. Put both pin forms in a `Dialog` opened by one "Add resource" button (visible only when `canEdit`). The dialog has two tabs: Link and Projects record. Keep the existing mutations.
9. **Readiness:** render as a `InsightTile` with a checklist. Done checks are muted with a check icon; open checks have a "Show" link. Keep "Complete Project anyway".
10. **Spacing:**
    - 16px between tiles on phones and 24px between sections;
    - left column: progress, headline grid, scope chart, needs attention, active work, delivery row, updates;
    - right column: resources, readiness, activity;
    - on phones, a single column in that order;
    - no section repeats its heading inside its tile.
11. **Tests:**
    - update `project-overview.test.tsx` and `overview-model.test.ts`;
    - progress tile numbers equal the contract;
    - an unavailable metric shows the unavailable state;
    - all-zero runs show "No runs yet";
    - the pin dialog opens only for editors;
    - the plural fix.

## Constraints

- Don't edit: `src/features/home/**`, `src/app/(app)/_components/**`, `src/app/(app)/my-work/**`, `src/features/projects/components/my-work-sections.tsx`, `src/features/{fleet,agents,delivery}/**`, `src/design-system/theme/tokens.css`, `apps/api/**`, `sdk/**`. If an insight component is missing something, add it in `src/design-system/insights/` with a test, and list it in your report.
- No raw colours (a test enforces it).
- Heavy commands only through `eight76 heavy`; vitest by path with `--maxWorkers=1`.
- Don't commit, push, switch branches, stash or reset.

## Out of scope

Goal and Issue overviews, new metrics, updates panel redesign.

## Verification

Report real output for:

- web `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- `npx vitest run src/features/projects/overview src/design-system/insights --maxWorkers=1`
- `npx eslint src/features/projects/overview "src/app/(app)/projects/[projectId]/_components"`

## Deliverables

Write `plans/projects-insights/reports/05-project-overview-insights.md` (Summary, Changes, Changed files, Verification table, Deviations, Known limitations). Include a short before-and-after description of the layout per breakpoint.
