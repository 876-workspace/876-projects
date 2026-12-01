# Grid view for Runs and Issues report

Phase 5 of `plans/console-design-system` (Issue PROJ-242, branch `feat/console-design-system`).

Status: **completed** (ready for orchestrator review and host-level typecheck/screenshots).

## Summary

Added a dense spreadsheet grid view (reference frame `f05.png`) built strictly on Console tokens and `src/design-system/` modules (`DataTable variant="grid"`, `DataTableColumnHeader`, `ListViewSwitcher`, `ResourceToolbar`, `ViewHeading`, `Badge`, `Card`, `Checkbox`, `Empty`) to all three scoped routes:
- Runs list (`src/app/(app)/runs`)
- Org Issues list (`src/app/(app)/issues/(list)`)
- Project Issues list (`src/app/(app)/projects/[projectId]/issues`)

Key capabilities delivered:
1. **View switching & preference persistence:** Console's `ListViewSwitcher` (`['list', 'grid']`) switches between the existing list view and the new dense grid view on all three routes, persisted with Console's view-preference mechanism (`runs.layout`, `issues.layout`, `project-issues.layout`) without adding new URL query parameters.
2. **Dense grid anatomy (real API data only, D03):** Numbered rows (`#`), sticky header, column icons, status pills (`Badge variant="pill"`), agent/owner/assignee chips with brand icons or initials avatars, UTC dates, durations, and cost/token columns where returned by the Projects API (`projects.delivery.usage.summary` with `groupBy: 'run'` and `runtimeSummary.tokens` on Runs; `estimate` and `subIssueCount` on Issues). No placeholder or invented metrics.
3. **Single toolbar row (Phase 3 contract):** Every route uses one `ResourceToolbar` row containing `ListViewSwitcher`, `Hide fields`, `Filter`, `Group`, and `Sort` in grid mode (reusing Projects' existing filters, `IssueDisplayState`, and saved-view logic with zero new URL parameters). Removed the nested filter bars on `/runs` and on `/issues`'s bottom "Active now" card.
4. **Loaded-page summary footer:** Sticky grid footer (`<tfoot>`) and phone summary footer display loaded-page record counts (`N runs (loaded page)` / `N issues (loaded page)`) plus loaded-page averages/sums (`Page avg` duration, `Page sum` cost/tokens/tasks on Runs; `Page sum` estimate with avg tooltip and `Page sum` sub-issues on Issues), clearly labelled as loaded-page totals.
5. **Saved views in the left list:** Added `SavedViewsRail` (desktop `lg:flex` left pane on Console tokens) beside the Issues grid on `/issues` and `/projects/[projectId]/issues`, and wired tenant saved-view loading and filter application into `src/app/(app)/issues/(list)/page.tsx` so both the global sidebar's "Saved views" links and the grid's left list resolve real saved views.
6. **Phone fallback:** `DataTable` automatically collapses below `md` to Console's phone list (`.ds-mrow`) with group headers and phone footer summaries.

## Changes — earlier worker vs this continuation

### Earlier worker (in working tree before handoff; kept and built upon)

- `src/components/ui/lib/list-view.ts` & `src/components/ui/components/list-view-switcher.tsx`: added `'grid'` to `ListView` union, default-option fallback in `resolveListView`, and grid icon/label while preserving `ALL_LIST_VIEWS`.
- `src/design-system/data/data-table-column-header.tsx`: added optional `icon` and `align` props.
- `src/design-system/data/data-table.tsx`: configured Console's `DataTable` directly with `variant="grid"`, `numberedRows`, `stickyHeader`, `showFooter`, `footerSummary`, `phoneFooterMetrics`, inline `groups`, controlled `columnVisibility`/`sorting`/`rowSelection`, and Console phone list fallback.
- `src/design-system/data/list-view-switcher.tsx`: added `'grid'` support, controlled `onValueChange` mode, `listViewFromPreference`, `useStoredListView`, `ListViewPreferenceProvider`, and `useListViewPreferenceContext`.
- `src/features/delivery/components/runs-grid-model.ts` & `src/features/delivery/components/runs-grid.tsx`: built the Runs grid pure data model and `RunsGrid` component on `DataTable variant="grid"`.
- `plans/console-design-system/reports/05-grid-view.md`: started partial report.

### This continuation

- **Design-system refinements & React 19 lint fixes:**
  - `src/design-system/data/list-view-switcher.tsx`: split URL-link vs controlled button mode so preference-backed switchers avoid calling `useSearchParams()`; backed `useStoredListView` and `ListViewPreferenceProvider` with `useViewPreferences` + `useSyncExternalStore` so switching List/Grid is instant without redundant `router.refresh()` round-trips and satisfies `react-hooks/set-state-in-effect`.
  - `src/design-system/data/data-table.tsx`: removed render-time ref mutation/read (`rowNumberMapRef`) in favor of pure render-time `visualRowNumbers` lookup (satisfying `react-hooks/refs`).
  - `src/design-system/data/list-view-switcher.test.tsx`: added test for stored-preference List/Grid switching without URL query params.
- **Runs workspace (`/runs`):**
  - `src/features/delivery/components/runs-grid-model.ts`: added `buildRunsUsageQuery` (90-day default clamped within the 366-day API limit).
  - `src/features/delivery/components/runs-workspace.tsx`: created unified `/runs` workspace with one Console `ResourceToolbar` (`ListViewSwitcher`, `Hide fields`, `Filter`, `Group`, `Sort` in grid mode; `Filter`, `Display` in list mode; `AI catalogue` and `Run reports` in `⋯`; `ActiveFilterChips` underneath).
  - `src/app/(app)/runs/page.tsx`: wired `RunsWorkspace` with server-loaded `agentSessions`, `projects`, `delivery.usage.summary` (`groupBy: 'run'`), `memberLabels`, and `fleet`.
  - `src/features/delivery/components/agent-sessions-data.tsx` & `src/features/agents/agents-page.tsx`: added optional `showFilters = true` prop (eliminating the stray filter bar inside `/issues`'s bottom "Active now" card) and extracted `serverTime()` to satisfy `react-hooks/purity`.
  - `src/features/delivery/components/runs-grid.test.tsx`: added 5 unit tests covering `runs-grid-model`, `RunsGrid`, and `RunsWorkspace`.
- **Issues grid, single toolbar, and saved views (`/issues`, `/projects/[projectId]/issues`):**
  - `src/features/projects/components/issues-grid-model.ts` & `src/features/projects/components/issues-grid.tsx`: built `IssuesGrid` on `DataTable variant="grid"` with numbered rows, sticky header, column icons, status pills, initials assignee chips, UTC dates, loaded-page footer sums/averages (`estimate`, `subIssueCount`), inline grouping via `createIssueGroups`, column hiding via `ISSUE_DISPLAY_PROPERTIES`, `IssueSelectionProvider` integration, and Console phone list fallback.
  - `src/features/projects/components/issues-grid-controls.tsx`: added `IssuesGridControlsProvider`, `IssuesViewLayout`, and `IssuesCollectionView`.
  - `src/features/projects/saved-views/saved-views-rail.tsx`: added compact left saved-views list for desktop grid mode built on Console tokens.
  - `src/features/projects/components/issues-data.tsx`: wired `IssuesCollectionView` inside `IssueSelectionProvider`.
  - `src/features/projects/components/issue-filter-bar.tsx` & `src/types/issues.ts`: added `ListViewSwitcher` and grid-mode `Hide fields` / `Group` / `Sort` controls in the single `ResourceToolbar` row reusing `IssueDisplayState` (`?d=`, `?group=`, `?order=`, `saveIssueDisplayPreference`); widened `IssueSearchParams.view` to `string` for saved view IDs.
  - `src/app/(app)/issues/(list)/page.tsx`: wrapped in `ListViewPreferenceProvider('issues.layout')`, loaded tenant issue `savedViews` (applying `saved.filters` and rendering them in `ViewHeading` and `SavedViewsRail`), and passed `showFilters={false}` to the bottom `AgentSessionsData`.
  - `src/features/projects/saved-views/work-filter.ts`, `project-work-tabs.tsx`, `project-work-tabs.test.tsx`, & `src/app/(app)/projects/[projectId]/issues/page.tsx`: wrapped in `ListViewPreferenceProvider('project-issues.layout')` + `IssuesGridControlsProvider`, wired `ListViewSwitcher`, `Hide fields`, `Filter` (Team + already-declared `?priority=`), `Group`, `Sort`, and left `SavedViewsRail` with no new query parameters.
  - `src/features/projects/components/issues-grid.test.tsx`: added 5 unit tests covering `issues-grid-model`, `IssuesGrid`, `IssueFilterBar` grid mode, `IssuesViewLayout`, and `SavedViewsRail`.

## Changed files

27 uncommitted files (17 modified, 10 untracked including this report):

- Modified:
  - `src/app/(app)/issues/(list)/page.tsx`
  - `src/app/(app)/projects/[projectId]/issues/page.tsx`
  - `src/app/(app)/runs/page.tsx`
  - `src/components/ui/components/list-view-switcher.tsx`
  - `src/components/ui/lib/list-view.ts`
  - `src/design-system/data/data-table-column-header.tsx`
  - `src/design-system/data/data-table.tsx`
  - `src/design-system/data/list-view-switcher.test.tsx`
  - `src/design-system/data/list-view-switcher.tsx`
  - `src/features/agents/agents-page.tsx` *(out-of-scope minimal 2-line optional `showFilters = true` prop so `/issues` has no stray filter bar inside "Active now")*
  - `src/features/delivery/components/agent-sessions-data.tsx`
  - `src/features/projects/components/issue-filter-bar.tsx`
  - `src/features/projects/components/issues-data.tsx`
  - `src/features/projects/saved-views/project-work-tabs.test.tsx`
  - `src/features/projects/saved-views/project-work-tabs.tsx`
  - `src/features/projects/saved-views/work-filter.ts`
  - `src/types/issues.ts`
- Added:
  - `plans/console-design-system/reports/05-grid-view.md`
  - `src/features/delivery/components/runs-grid-model.ts`
  - `src/features/delivery/components/runs-grid.test.tsx`
  - `src/features/delivery/components/runs-grid.tsx`
  - `src/features/delivery/components/runs-workspace.tsx`
  - `src/features/projects/components/issues-grid-controls.tsx`
  - `src/features/projects/components/issues-grid-model.ts`
  - `src/features/projects/components/issues-grid.test.tsx`
  - `src/features/projects/components/issues-grid.tsx`
  - `src/features/projects/saved-views/saved-views-rail.tsx`

## Verification

| Check | Command | Result | Status |
| --- | --- | --- | --- |
| No raw colours guard | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/design-system/theme/no-raw-colours.test.ts` | 1 file passed, 20/20 tests passed | observed |
| No `projects-*` wrapper imports | `grep -rE "design-system/[a-z]+/projects-" src` | 0 matches | observed |
| DataTable unit tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/design-system/data/data-table.test.tsx` | 1 file passed, 9/9 tests passed | observed |
| DataTableColumnHeader unit tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/design-system/data/data-table-column-header.test.tsx` | 1 file passed, 2/2 tests passed | observed |
| Design-system ListViewSwitcher tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/design-system/data/list-view-switcher.test.tsx` | 1 file passed, 8/8 tests passed | observed |
| UI ListViewSwitcher tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/components/ui/components/list-view-switcher.test.tsx` | 1 file passed, 7/7 tests passed | observed |
| RunsGrid & RunsWorkspace tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/delivery/components/runs-grid.test.tsx` | 1 file passed, 5/5 tests passed | observed |
| IssuesGrid & SavedViewsRail tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/projects/components/issues-grid.test.tsx` | 1 file passed, 5/5 tests passed | observed |
| IssueFilterBar tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/projects/components/issue-filter-bar.test.tsx` | 1 file passed, 18/18 tests passed | observed |
| IssueDisplayMenu tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/projects/components/issue-display-menu.test.tsx` | 1 file passed, 5/5 tests passed | observed |
| ProjectWorkTabs tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/projects/saved-views/project-work-tabs.test.tsx` | 1 file passed, 3/3 tests passed | observed |
| ProjectIssuesPage test | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 "src/app/(app)/projects/[projectId]/issues/page.test.tsx"` | 1 file passed, 1/1 test passed | observed |
| Work filter tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/projects/saved-views/work-filter.test.ts` | 1 file passed, 3/3 tests passed | observed |
| AgentsPage tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/agents/agents-page.test.tsx` | 1 file passed, 40/40 tests passed | observed |
| Scoped ESLint (all 26 changed TS/TSX files) | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/eslint <26 changed files>` (2 batches: 15 + 11) | 0 errors, 0 warnings | observed |
| Typecheck (`pnpm typecheck` / full `tsc`) | `pnpm typecheck` | Forbidden on this 3.7 GB RAM host per Brief constraint | not run |
| Full lint (`pnpm lint`) | `pnpm lint` | Scoped ESLint run on all 26 changed files per Brief constraint | not run |
| Screenshots (`plans/console-design-system/reports/05-screenshots/`) | Playwright screenshots (light/dark, desktop/phone) | Requires `next dev` / `next build`, which are forbidden on this 3.7 GB RAM host | not run |
| Docs check | `projects_workflow` `docs.check` | Refused by 876 Projects MCP (`Supply project or set PROJECTS_PROJECT_ID`; with `project: "PROJ"`, `project is outside the authorized scope`). Phase 8 covers documentation | not run (876 MCP refusal) |

## Notes and follow-up actions

- **Host-level checks before commit:** Run `pnpm typecheck` and capture Playwright light/dark desktop & phone screenshots into `plans/console-design-system/reports/05-screenshots/` on a host with sufficient RAM.
- **API data gaps (D03):**
  - Issues returned by `projects.issues.list` do not carry token/cost fields or actual runtime duration rollups, so the Issues grid omits cost/token columns and summarizes loaded-page `estimate` and `subIssueCount` instead.
  - Runs cost/tokens come from `projects.delivery.usage.summary` (`groupBy: 'run'`, 90-day window) with fallback to `session.runtimeSummary.tokens` for tokens; unpriced runs show `—` and are excluded from the priced cost sum.
- **Documentation:** Phase 8 (`08-documentation.md`) owns publishing 876 Projects documentation for the design system and new grid layouts.
