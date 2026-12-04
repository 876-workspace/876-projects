# Move the Issues, Goals, Initiatives and Plans lists to status view headings

Issue: PROJ-309 · Plan: Projects statistics and insights, Phase 4 · Worker: Codex Sol medium (claude2 Sonnet high if Codex is out)

## Objective

Every main list in Projects picks its status view from the page title (`ViewHeading`), as Console does. No list puts a row of status buttons, tabs or chips on the page. Search and the secondary filters stay behind a single Filter control.

## Where you work

Only in `/root/wt/projects-insights` (branch `feat/projects-insights`; `node_modules` linked). Another worker is adding `src/design-system/insights/` and editing the design gallery at the same time. Don't touch them.

## What exists (verified 2026-12-04)

- `ViewHeading` (`src/design-system/data/view-heading.tsx`): a URL-backed dropdown title. Props: `label`, `views` or `sections`, `paramKey` (default `status`), `basePath`, `defaultValue` (status views default to `active` when present), `searchable`, `resource`, `initialPreference`. Personal default views come from `useViewPreference`.
- Console reference (876 PR #918, `apps/console` in `/root/projects/876`):
  - a bare status view selects Active when available;
  - an explicit URL and the personal default take precedence;
  - the heading and the returned records always agree;
  - pages keep a plain heading where the API can't filter by status safely.
- Projects lists today:
  - **Issues** `src/app/(app)/issues/(list)/page.tsx` already passes a `ViewHeading` into `IssueFilterBar` (`src/features/projects/components/issue-filter-bar.tsx`, which also has `ActiveFilterChips`, a Filter popover with State, GitHub and Project fields, Group and Sort). The same bar is used by `src/app/(app)/board/page.tsx` and `src/features/projects/saved-views/project-work-tabs.tsx`. Check that the State field in the Filter popover does not duplicate the heading's status views; if it does, remove it from the popover.
  - **Projects** `src/features/projects/portfolio/projects-portfolio-view.tsx` around line 380 offers only an `Active` default view plus saved views. Add the status views the API supports (`planned|active|paused|completed|canceled`, see `apps/api/prisma/schema/project.prisma:18`): Active (planned and active), Paused, Completed, Canceled, All. Check how the portfolio data loader filters, and filter on the server, not in the browser.
  - **Goals** `src/features/projects/components/goal-filter-bar.tsx` already uses `ViewHeading`. Check for a second status control.
  - **Initiatives** `src/features/initiatives/initiative-filter-bar.tsx` (used by `initiatives-data.tsx`) and `initiative-view-tabs.tsx`: move status choices into the heading and remove the tab row if it only switches status.
  - **Plans** `src/features/collaboration/components/plan-filter-bar.tsx`: same.
  - **Decisions** `src/features/decisions/decision-log.tsx`: same, if it has a status row.
- Phone layout rules live in `src/design-system/theme/phone.css`. Look for rows that only show on phones (`md:hidden`, `sm:hidden`) and render a status switcher; the owner saw "All / Active" buttons on list pages on an iPhone.

## Requirements

1. For each list above, list every control that chooses a status or lifecycle (buttons, tabs, `SegmentedControl`, `RouteTabs`, chips, a State field), on desktop and phone. Put the table at the top of your report.
2. Move each status choice into that list's `ViewHeading`.
   - Views come from real states: workflow categories for Issues (Active = backlog, unstarted and started; Completed; Canceled; All), and the stored status values for the other resources.
   - Pass counts only when the loader already has them; never fetch extra pages to count.
3. Remove the duplicate on-page controls.
   - Keep one Filter control (existing popover or sheet) for secondary filters.
   - Keep search, Group, Sort and the list/board switcher.
   - On phones the heading, search and Filter fit on one or two lines.
4. Behaviour:
   - changing the view keeps other query parameters and resets the page or cursor;
   - an explicit `?status=all` shows everything;
   - the heading text always matches the records shown;
   - a saved personal default still applies when the URL has no status.
5. Tests:
   - extend each list's existing tests (look for `*.test.tsx` next to the components, and `view-heading-pages.test.tsx`) for the views offered, the default view, `all`, and that no status control renders outside the heading;
   - for Projects, a loader test that a status view filters on the server.

## Constraints

- Don't edit: `src/features/{fleet,agents,delivery}/**`, `src/app/(app)/runs/**`, `src/design-system/theme/tokens.css`, `src/design-system/insights/**`, `src/app/(app)/design/**`, `apps/api/prisma/**`.
- If a list needs a server-side status filter that doesn't exist, add it to that resource's existing list endpoint and SDK method in the same style. Don't change unrelated endpoints.
- No compatibility params: remove an old query parameter outright if it is replaced.
- Heavy commands only through `eight76 heavy`; vitest by path with `--maxWorkers=1`. Before any command, set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`; no `*-db` test configs.
- Don't commit, push, switch branches, stash or reset.

## Out of scope

Runs, sessions and fleet lists (another orchestrator owns them); saved-view sharing; new filters.

## Verification

Report real output for:

- web `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- `pnpm --filter @876/projects-api typecheck`, if you changed the API
- the list test files you changed, by path

## Deliverables

Write `plans/projects-insights/reports/04-list-status-view-headings.md`: the control inventory table first, then Summary, Changes, Changed files, Verification table, Deviations and Known limitations.
