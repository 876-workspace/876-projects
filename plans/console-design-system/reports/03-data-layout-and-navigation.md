# Console data, layout and navigation modules report

Phase 3 of `plans/console-design-system` (PROJ-242).

## Summary

Console's `data/` (including `dashboard-charts/`), `layout/` and `navigation/` modules are copied into `src/design-system/`, every listed Projects-only wrapper and legacy CSS stylesheet (`projects-table.css`, `projects-layout.css`, `src/components/shell/phone.css`) is deleted, the Projects sidebar and phone navigation are rebuilt on Console's `AppShell` and `navigation/destinations`, list pages are consolidated onto Console's single `ResourceToolbar` (`ViewHeading` on the left, `Filter`/`Display` menu buttons on the right, removable `ActiveFilterChips` in one row underneath), and `/design` showcases the new modules.

An earlier worker performed the bulk of the migration (509 uncommitted files) before running out of quota without writing a report. This continuation inventoried the tree against Brief 03, fixed all remaining broken imports, missing named exports, and Console component prop mismatches (`DataTableSkeleton`, `PageBack`, `SegmentedControl`, `ListChecks`, `table-density.test.tsx`), consolidated the remaining standalone filter bars (`settings/users`, `reports/delivery`, `reports/deployed`, `calendar`, `agents` / `runs`), deleted 4 superseded Phase 2 pattern wrappers (8 files) plus stale `eslint.config.mjs` entries, aligned `captures-data`, `cycle-list-data` and `goal-list-data` table breakpoints to `md:` (`48rem`), and verified 10 scoped single-file Vitest suites (10/10 files, 93/93 tests passing) plus static import, export, prop, wrapper-grep, and raw-colour checks.

Full `pnpm typecheck`, `pnpm lint`, multi-file test runs, and Playwright screenshots were not run because the host had 0 MB free swap and the Brief strictly forbade `tsc`, `next build`, `next dev`, `eslint`, and multi-file `vitest` due to the host OOM killer.

## Changes — earlier worker vs this continuation

### Earlier worker (already in working tree, uncommitted — 509 files)

- **Copied Console modules into `src/design-system/`** (63 Console files with tests, plus Projects-adapted `metric-results.fixture.ts`, `hatch-bar.test.tsx`, `phone-title-bar.test.tsx`):
  - `data/`: `accordion.tsx`, `dashboard.tsx` (+ test), `dashboard-tile.tsx` (+ test), `dashboard-charts/` (`donut-legend`, `grouped-bars`, `hatch-columns`, `headline`, `ranked-list`, `segmented-bar`, `trend`, `dashboard-charts.test.tsx`), `data-cards-skeleton.tsx`, `data-list-skeleton.tsx`, `data-table.tsx` (+ test), `data-table-column-header.tsx` (+ test), `data-table-pagination.tsx` (+ test), `data-table-skeleton.tsx`, `detail-card.tsx` (+ test), `fact-row.tsx`, `hatch-bar.tsx`, `insight-card.tsx`, `list-detail-section.tsx`, `list-pane.tsx` (+ test), `list-row.tsx`, `list-view-switcher.tsx` (+ test), `masked-value.tsx` (+ test), `resource-toolbar.tsx` (+ test), `route-tabs.tsx`, `segmented-control.tsx`, `stat.tsx`, `table.tsx`, `table-density.ts`, `use-view-preference.ts`, `view-heading.tsx` (+ tests).
  - `layout/`: `app-error.tsx`, `app-shell.tsx`, `floating-actions.tsx`, `list-detail-shell.tsx`, `page.tsx`, `phone-title-bar.tsx` (+ test), `segment-error.tsx`, `sidebar-cookie.ts`.
  - `navigation/`: `destination-icon.tsx`, `destinations.ts` (+ test), `grouped-list.tsx` (+ test).
- **Copied Console / 876 support modules** (11 files):
  - `src/components/ui/dashboard/charts/model.ts`
  - `src/components/ui/dashboard/charts/sr-table.tsx`
  - `src/components/ui/dashboard/spans.ts`
  - `src/lib/client/view-preferences.ts`
  - `src/lib/dashboards/layout.ts`
  - `src/lib/data-protection/copy.ts`
  - `src/lib/metrics/definition.ts`
  - `src/lib/metrics/result.ts`
  - `src/lib/personalization/react.ts`
  - `src/lib/personalization/views.ts`
  - `src/lib/reports/periods.ts`
- **Deleted 46 replaced files:** all Brief-listed `projects-*` wrappers and legacy modules (`issues-table`, `projects-board`, `projects-pagination`, `projects-table`, `projects-table-card`, `projects-table-row`, `stat-block`, `status-dot`, `status-tones`, `table-density-toggle`, `detail-fact-rail`, `projects-frame`, `projects-page-header`, `projects-rail`, `projects-sidebar`, `projects-tab-strip`, `nav-path`), `projects-table.css`, `projects-layout.css`, `src/components/shell/phone.css`, `status-pill`, `toolbar-trigger`, and shell navigation modules superseded by `src/design-system/navigation/`.
- **Rebuilt shell & relocated domain/pattern helpers:** `src/components/shell/shell.tsx`, `sidebar.tsx` (+ test), `nav-active.ts`; `src/components/patterns/` (`detail/detail-hero.tsx`, `density-control.tsx`, `filter-chips.ts`, `list-filter-menu.tsx`, `rail-section.tsx`, `record-table-row.tsx`, `work-item-icon.tsx`, `work-item-row.tsx`); `src/features/projects/` (`status-tones.ts`, `components/issue-board.tsx`, `components/issues-table.tsx`, `components/issue-ref-row.tsx`); `src/features/delivery/components/verification-bar.tsx`.
- **Migrated 375 importers** across `src/app/`, `src/components/`, `src/design-system/`, and `src/features/`, and added `src/app/(app)/design/_components/data-layout-specimens.tsx`.

### This continuation (37 files edited, 8 deleted, 1 report created)

1. **Fixed broken imports, missing named exports, and Console component prop mismatches:**
   - `src/features/projects/docs/project-docs-readiness.tsx`: fixed broken import `@/design-system/forms/segmented-control` -> `@/design-system/data/segmented-control`, updated props `aria-label` -> `ariaLabel` and `onChange` -> `onValueChange`, and preserved button text structure for `project-docs-readiness.test.tsx`.
   - `src/app/(app)/design/_components/data-layout-specimens.tsx`: replaced missing `ListChecks` icon import with `ClipboardList` and updated `SegmentedControl` props (`ariaLabel`, `onValueChange`).
   - `src/design-system/data/table-density.test.tsx`: updated obsolete test from retired `parseTableDensity`/`useTableDensity` to Console's `COMPACT_VIEW_REF`, `densityFromPreference`, and `densityResource`.
   - Fixed `<PageBack>` children -> `label` prop across 7 pages: `src/app/(app)/activity/page.tsx`, `src/app/(app)/m/[moduleKey]/page.tsx`, `src/app/(app)/m/[moduleKey]/reports/page.tsx`, `src/app/(app)/projects/[projectId]/m/[moduleKey]/page.tsx`, `src/app/(app)/reports/runs/page.tsx`, `src/app/(app)/runs/ai-catalog/page.tsx`, `src/app/(app)/time/approvals/page.tsx`.
   - Fixed `DataTableSkeleton` import (`@/design-system/data/data-table` -> `@/design-system/data/data-table-skeleton`) and numeric `columns={N}` -> typed `DataTableSkeletonColumn[]` (with `card={false}` where nested in a `Card`) across 15 pages (16 occurrences): `cycles`, `goals`, `inbox`, `initiatives`, `issues/(list)`, `projects/(list)`, `projects/[projectId]/issues`, `reports`, `reports/budget-variance`, `reports/delivery`, `reports/time`, `reports/work`, `reports/workload`, `time`, `time/approvals`.
2. **Consolidated remaining standalone list-page filter bars onto `ResourceToolbar`:**
   - `src/app/(app)/settings/users/_components/users-shell.tsx` & `users-list.tsx`: removed the standalone `<form method="get">` with four `<NativeSelect>` filters and card-level `DensityControl` from `UsersList`; moved `Projects access`, `Type`, `Role`, and `Team` filters into a single `ListFilterMenu`, row density into a `Display` `ListMenuButton`, and active filters into `ActiveFilterChips` on `UsersShell`'s `ResourceToolbar`.
   - `src/app/(app)/reports/delivery/page.tsx`, `src/features/reports/components/delivery-report-data.tsx`, `src/features/reports/components/delivery-report-view.tsx`: merged the standalone `ListFilterMenu` + `ActiveFilterChips` bar into the page's single `ResourceToolbar` alongside `CsvExportLink`.
   - `src/app/(app)/reports/deployed/page.tsx` & `src/features/reports/components/deployed-report-view.tsx`: moved the `Current`/`Shipped` view switch, Shipped `Filter` (`ListFilterMenu`), `Export` button, and `ActiveFilterChips` into the page's single `ResourceToolbar`, removing the standalone tab strip and card-header filter controls.
   - `src/app/(app)/calendar/page.tsx` & `src/features/projects/components/calendar-data.tsx`: moved `Calendar` onto `ResourceToolbar` with `ViewHeading` (Month/Week/List) on the left, `UrlFilterMenu` (Project) + `Add event` on the right, and `ActiveFilterChips` underneath, removing `SegmentedLinks` and the standalone `<form action="/calendar">` filter row from `CalendarData`.
   - `src/app/(app)/agents/page.tsx`, `src/features/agents/agents-page.tsx`, and updated tests (`agents-page.test.tsx`, `agents-page.fleet.test.tsx`, `agents-page.users.test.tsx`): replaced the raw `<select>`/`<input>`/`<button>` filter bar (shown on `/agents` and embedded on `/runs`) with `ResourceToolbar` (on `/agents`), `ListFilterMenu` (State, Harness, Project), `ListMenuButton` ("Display": Me/Organization scope + Group by machine), and `ActiveFilterChips`.
3. **Deleted superseded Phase 2 pattern wrappers & stale lint entries:**
   - Deleted 8 unused files: `src/components/patterns/filter-select.tsx` (+ test), `src/components/patterns/query-search-bar.tsx` (+ test), `src/components/patterns/removable-filter-chip.tsx` (+ test), `src/components/patterns/segmented-links.tsx` (+ test).
   - Removed the 4 deleted `src/design-system/*/projects-*.tsx` paths from `eslint.config.mjs`.
4. **Aligned table phone/desktop breakpoint to `48rem` (`md:`):**
   - Updated `sm:hidden`/`hidden sm:block` to `md:hidden`/`hidden md:block` in `src/features/projects/components/captures-data.tsx`, `cycle-list-data.tsx`, and `goal-list-data.tsx` to match Console's `tokens.css` and `DataTableSkeleton`.

## Replaced modules

| Deleted module | Replacement |
| --- | --- |
| `src/design-system/data/issues-table.tsx` (+ test) | Moved domain table to `src/features/projects/components/issues-table.tsx` on Console `Table` / `RecordTableRow` |
| `src/design-system/data/projects-board.tsx` (+ test) | Moved domain board to `src/features/projects/components/issue-board.tsx` |
| `src/design-system/data/projects-pagination.tsx` (+ test) | `src/design-system/data/data-table-pagination.tsx` (`DataTablePagination`) |
| `src/design-system/data/projects-table.tsx` | `src/design-system/data/table.tsx` (`Table*`), `data-table.tsx` (`DataTable`), `data-table-skeleton.tsx` (`DataTableSkeleton`) |
| `src/design-system/data/projects-table-card.tsx` (+ test) | `src/design-system/data/card.tsx` (`Card*`) + `Table` |
| `src/design-system/data/projects-table-row.tsx` | `src/components/patterns/record-table-row.tsx` (`RecordTableRow`) on Console `TableRow` |
| `src/design-system/data/projects-table.css` | Deleted; Console `theme/components.css` owns `.ds-table`, `.ds-mrow`, `.ds-status` |
| `src/design-system/data/stat-block.tsx` (+ test) | `src/design-system/data/stat.tsx` (`Stat`) |
| `src/design-system/data/status-dot.tsx` | `src/design-system/primitives/badge.tsx` (`Badge`, `variant="dot"` / `pill`) |
| `src/design-system/data/status-tones.ts` | Relocated domain status-to-tone mappers to `src/features/projects/status-tones.ts` |
| `src/design-system/data/table-density-toggle.tsx` (+ test) | `src/components/patterns/density-control.tsx` (`DensityControl`, `useListDensity`) on Console `SegmentedControl` + `table-density.ts` |
| `src/design-system/data/work-item-icon.tsx` (+ test) | Moved domain icon to `src/components/patterns/work-item-icon.tsx` (+ test) |
| `src/design-system/data/work-item-row.tsx` (+ test) | Moved domain row to `src/components/patterns/work-item-row.tsx` (+ test) |
| `src/design-system/layout/detail-fact-rail.tsx` | `src/design-system/data/fact-row.tsx` (`FactList`, `FactRow`) + `src/components/patterns/rail-section.tsx` |
| `src/design-system/layout/nav-path.ts` (+ test) | `src/components/shell/nav-active.ts` (`isActiveProjectsPath`) |
| `src/design-system/layout/projects-frame.tsx` | `src/design-system/layout/app-shell.tsx` (`AppShell*`) + `page.tsx` (`Page`) |
| `src/design-system/layout/projects-layout.css` (+ test) | Deleted; Console `theme/sidebar.css`, `theme/phone.css`, `theme/components.css`, and `globals.css` own layout styles |
| `src/design-system/layout/projects-page-header.tsx` | `src/design-system/data/resource-toolbar.tsx` (`ResourceToolbar`) and `src/design-system/layout/page.tsx` (`PageHeader`, `PageTitle`, `PageDescription`) |
| `src/design-system/layout/projects-rail.tsx` (+ test) | `src/components/patterns/rail-section.tsx` + Console `Card` / `FactList` |
| `src/design-system/layout/projects-sidebar.tsx` (+ test) | `src/components/shell/sidebar.tsx` (+ test) on Console `AppShell` + `sidebar.css` |
| `src/design-system/layout/projects-tab-strip.tsx` (+ test) | `src/design-system/data/route-tabs.tsx` (`RouteTabs`) |
| `src/components/shell/{destination-icon,destinations,grouped-list,phone-title-bar,page-back,phone.css}` (+ tests) | `src/design-system/navigation/{destination-icon,destinations,grouped-list}` and `src/design-system/layout/{phone-title-bar,page}` + `theme/phone.css` |
| `src/components/patterns/{status-pill,filter-select,query-search-bar,removable-filter-chip,segmented-links}` (+ tests) | Console `Badge`, `InlineSearchInput`, `SegmentedControl`, `ViewHeading`, and `list-filter-menu.tsx` (`ListFilterMenu`, `UrlFilterMenu`, `UrlSearchControl`, `ActiveFilterChips`) |
| `src/features/projects/components/toolbar-trigger.ts` | `src/components/patterns/list-filter-menu.tsx` (`TOOLBAR_CONTROL_TRIGGER_CLASS`) |

## Projects modules kept / relocated and why

| Path | Reason kept |
| --- | --- |
| `src/components/patterns/list-filter-menu.tsx` & `filter-chips.ts` & `filter-href.ts` | Projects' unified list `Filter`/`Display` popover menu, URL-backed `UrlFilterMenu`/`UrlSearchControl`, and removable `ActiveFilterChips` row under `ResourceToolbar` (Brief requirement 8) |
| `src/components/patterns/density-control.tsx` | Bridges Console's `table-density.ts` + `useViewPreference` + `SegmentedControl` for Projects list density menus |
| `src/components/patterns/record-table-row.tsx` | Whole-row keyboard/click navigation on Console `TableRow` for Projects lists |
| `src/components/patterns/detail/detail-hero.tsx` | Responsive phone hero card / desktop record header built on Console `PageTitle` and tokens across 18 detail routes |
| `src/components/patterns/rail-section.tsx` | Sidebar metadata group helper for issue/goal/project detail rails |
| `src/components/patterns/section.tsx`, `entity-chip.tsx`, `command-menu.tsx` | Retained from Phase 2 (no Console equivalent for Projects section stacks, entity key chips, or `⌘K` registry) |
| `src/components/patterns/work-item-icon.tsx` & `work-item-row.tsx` | Domain-specific issue/work-item rendering relocated out of `src/design-system/data/` (Brief requirement 6) |
| `src/features/projects/status-tones.ts` & `components/{issue-board,issues-table,issue-ref-row}.tsx` | Domain-specific issue board, issue table, and status-tone maps relocated out of `src/design-system/data/` |
| `src/components/shell/{shell,sidebar,mobile-dock,account-sheet,bottom-sheet,global-add,phone-search,nav-active,nav-icons,hosted-navigation,primary-action,shell-chrome,theme-toggle}` | Projects app shell integrating Console `AppShell`, `sidebar-cookie`, and `navigation/destinations` with Projects' saved views, waiting counts, and global add FAB |

## List pages unified onto `ResourceToolbar` (Requirement 8)

| List page | Controls removed | Unified toolbar structure |
| --- | --- | --- |
| `/issues` (`issues/(list)/page.tsx`, `issue-filter-bar.tsx`) | Standalone inline filter selects, status tabs, search form bar | `ResourceToolbar` with `ViewHeading` (All / My / Created by me), `InlineSearchInput`, `Filter` (`ListFilterMenu` + `IssueFilterBuilder`), `Display` (`IssueDisplayMenu`), `New issue`, and `ActiveFilterChips` |
| `/board` (`board/page.tsx`, `issue-filter-bar.tsx`) | Standalone filter bar | `ResourceToolbar` via `IssueFilterBar` (`Filter`, `Display`, search, `ActiveFilterChips`) |
| `/projects/[projectId]/issues` (`project-work-tabs.tsx`) | Standalone saved-view tab strip and team `<NativeSelect>` | `ResourceToolbar` with `ViewHeading` (Default + Saved views), `Filter` (`ListFilterMenu` for Team), `New issue`, view actions in `⋯`, and `ActiveFilterChips` |
| `/projects` (`projects/(list)/page.tsx`, `projects-portfolio-view.tsx`) | Standalone status tabs, filter select row, signal toggle chips, layout/column bar | `ResourceToolbar` with `ViewHeading` (Default + Saved views), `InlineSearchInput`, `Filter` (`ListFilterMenu`), `Display` (`ListMenuButton`: Layout, Group by, Density, Columns), `New project`, and `ActiveFilterChips` |
| `/projects/[projectId]/runs` (`project-runs-view.tsx`) | Standalone Team / Issue / Agent select row | `ResourceToolbar` with `Filter` (`ListFilterMenu`) and `ActiveFilterChips` |
| `/runs` & `/agents` (`runs/page.tsx`, `agents/page.tsx`, `agents-page.tsx`) | Raw `<select>` State, `<input>` Harness/Project, Me/Organization group, Group by machine button | `ResourceToolbar` (on `/agents` and `/runs`), `Filter` (`ListFilterMenu`: State, Harness, Project), `Display` (`ListMenuButton`: Scope, Group by machine), and `ActiveFilterChips` |
| `/runs/ai-catalog` (`runs/ai-catalog/page.tsx`) | Standalone tab strip and filter form | `ResourceToolbar` with `ViewHeading` (Models / Harnesses / Providers / Routes / Organizations / Needs Review), `UrlSearchControl`, `UrlFilterMenu`, and `ActiveFilterChips` |
| `/goals` (`goals/page.tsx`, `goal-filter-bar.tsx`) | Standalone status segmented control and project select | `ResourceToolbar` with `ViewHeading` (status views), `Filter` (`ListFilterMenu`: Project, Status), `New goal`, and `ActiveFilterChips` |
| `/cycles` (`cycles/page.tsx`) | Standalone `SegmentedLinks` status filter | `ResourceToolbar` with `ViewHeading` (status views) and `New cycle` |
| `/projects/[projectId]/decisions` (`decisions/page.tsx`, `decision-log.tsx`) | Standalone Inbox/Log tabs, status toggle buttons, plan select | `ResourceToolbar` with `ViewHeading` (Inbox / All decisions), `InlineSearchInput`, `Filter` (`ListFilterMenu`: Status, Plan), and `ActiveFilterChips` |
| `/inbox` (`inbox/page.tsx`) | Standalone status segmented control | `ResourceToolbar` with `ViewHeading` (Inbox / Promoted / Discarded / All) |
| `/my-work` (`my-work/page.tsx`) | Legacy `ProjectsPageHeader` | `ResourceToolbar` |
| `/triage` (`triage/page.tsx`) | Standalone team switcher tabs | `ResourceToolbar` with `ViewHeading` (Teams with waiting counts) |
| `/initiatives` (`initiatives/page.tsx`, `initiative-filter-bar.tsx`) | Standalone view tabs, filter select row, sort/group selects | `ResourceToolbar` with `ViewHeading` (saved views), `Filter` (`ListFilterMenu`), `Display` (`ListMenuButton`), `New Initiative`, and `ActiveFilterChips` |
| `/calendar` (`calendar/page.tsx`, `calendar-data.tsx`) | Standalone `SegmentedLinks` (Month/Week/List) and `<form action="/calendar">` Project select + Apply/Clear row | `ResourceToolbar` with `ViewHeading` (Month / Week / List), `UrlFilterMenu` (Project), `Add event`, and `ActiveFilterChips` |
| `/reports/runs` (`report-library-filters.tsx`) | Standalone multi-row `<form method="get">` filter bar | `ResourceToolbar` with `Filter` (`ListFilterMenu`) and `ActiveFilterChips` |
| `/reports/ai-delivery` (`ai-delivery-filters.tsx`) | Standalone project filter form | `ResourceToolbar` with `Filter` (`ListFilterMenu`) and `ActiveFilterChips` |
| `/reports/delivery` (`reports/delivery/page.tsx`, `delivery-report-view.tsx`) | Standalone filter bar rendered below `ResourceToolbar` | Single `ResourceToolbar` with `Filter` (`ListFilterMenu`: Project, Unit), `CsvExportLink`, and `ActiveFilterChips` |
| `/reports/deployed` (`reports/deployed/page.tsx`, `deployed-report-view.tsx`) | Standalone `ds-segmented` tab strip and Shipped card-header `ListFilterMenu` | Single `ResourceToolbar` with Current/Shipped view switch, `Filter` (`ListFilterMenu`: From, To, Edition), `Export`, and `ActiveFilterChips` |
| `/reports/time`, `/reports`, `/reports/work`, `/reports/workload`, `/reports/budget-variance` | Legacy headers and standalone `groupBy` select on Time report | `ResourceToolbar` (with `UrlFilterMenu` + `ActiveFilterChips` on `/reports/time`, `CsvExportLink` in `controls`) |
| `/settings/users` (`users-shell.tsx`, `users-list.tsx`) | Standalone `<form method="get">` with 4 `<NativeSelect>` controls inside the card | Single `ResourceToolbar` with `ViewHeading` (Active / Suspended / All), `Filter` (`ListFilterMenu`: Projects access, Type, Role, Team), `Display` (`DensityControl`), and `ActiveFilterChips` |
| Other settings lists (`automation`, `capacity`, `custom-modules`, `docs-teamspaces`, `imports`, `integrations`, `layouts`, `shared-rules`, `teams`, `templates`, `webhooks`, `workflows`, `workflow-states`, `work-item-types`) & custom module lists (`/m/[moduleKey]`, `/projects/[projectId]/m/[moduleKey]`, `/projects/[projectId]/verification`, `/projects/[projectId]/docs/maintain`) | Legacy `ProjectsPageHeader` and standalone status/search bars | `ResourceToolbar` (with `UrlSearchControl`, `UrlFilterMenu` / `ListFilterMenu`, and `ActiveFilterChips` where filterable) |

## Changed files

526 uncommitted files in `/root/wt/projects-design-system` (383 modified, 54 deleted, 89 untracked including this report). No commits, pushes, stashes, or branch switches were made.

## Verification

| Check | Command | Result | Status |
| --- | --- | --- | --- |
| No `projects-*` wrapper imports | `grep -rE "design-system/[a-z]+/projects-" src packages apps` (and `rg` including `eslint.config.mjs`) | 0 matches (`packages/` does not exist in this repo) | observed |
| Local file import scan | Python static import resolver across all `.ts`/`.tsx`/`.js`/`.jsx`/`.css` files in `src/` | 0 broken local imports | observed |
| Named export scan | Python static named-import vs export verifier across `src/` | 0 missing named exports | observed |
| JSX prop audit | Python JSX prop check on copied Console components across `src/` | 0 issues | observed |
| Raw colour check | Python scan of `src/` using `no-raw-colours.test.ts` rules | 0 violations | observed |
| Destinations test (1/10) | `NODE_OPTIONS=--max-old-space-size=512 npx vitest run --maxWorkers=1 src/design-system/navigation/destinations.test.ts` | 1 file passed, 4/4 tests passed | observed |
| Unified toolbar test (2/10) | `NODE_OPTIONS=--max-old-space-size=512 npx vitest run --maxWorkers=1 src/design-system/data/view-heading-pages.test.tsx` | 1 file passed, 2/2 tests passed | observed |
| Table density test (3/10) | `NODE_OPTIONS=--max-old-space-size=512 npx vitest run --maxWorkers=1 src/design-system/data/table-density.test.tsx` | 1 file passed, 2/2 tests passed | observed |
| `/design` gallery test (4/10) | `NODE_OPTIONS=--max-old-space-size=512 npx vitest run --maxWorkers=1 "src/app/(app)/design/page.test.tsx"` | 1 file passed, 1/1 test passed | observed |
| Sidebar test (5/10) | `NODE_OPTIONS=--max-old-space-size=512 npx vitest run --maxWorkers=1 src/components/shell/sidebar.test.tsx` | 1 file passed, 12/12 tests passed | observed |
| Docs readiness test (6/10) | `NODE_OPTIONS=--max-old-space-size=512 npx vitest run --maxWorkers=1 src/features/projects/docs/project-docs-readiness.test.tsx` | 1 file passed, 12/12 tests passed | observed |
| Users shell test (7/10) | `NODE_OPTIONS=--max-old-space-size=512 npx vitest run --maxWorkers=1 "src/app/(app)/settings/users/_components/users-shell.test.tsx"` | 1 file passed, 6/6 tests passed | observed |
| Users list test (8/10) | `NODE_OPTIONS=--max-old-space-size=512 npx vitest run --maxWorkers=1 "src/app/(app)/settings/users/_components/users-list.test.tsx"` | 1 file passed, 13/13 tests passed | observed |
| Deployed report test (9/10) | `NODE_OPTIONS=--max-old-space-size=512 npx vitest run --maxWorkers=1 src/features/reports/components/deployed-report-view.test.tsx` | 1 file passed, 1/1 test passed | observed |
| Agents page test (10/10) | `NODE_OPTIONS=--max-old-space-size=512 npx vitest run --maxWorkers=1 src/features/agents/agents-page.test.tsx` | 1 file passed, 40/40 tests passed | observed |
| Typecheck | `pnpm typecheck` / `tsc --noEmit` | Forbidden by Brief memory constraint (host swap full; OOM killer) | not run |
| Lint | `pnpm lint` / `eslint` | Forbidden by Brief memory constraint (host swap full; OOM killer) | not run |
| Remaining test files | `agents-page.fleet.test.tsx`, `agents-page.users.test.tsx`, `delivery-report-view.test.tsx`, and other changed suites | Stopped at Brief's 10-file Vitest limit | not run |
| Screenshots | Playwright light & dark, desktop & phone into `plans/console-design-system/reports/03-screenshots/` | Requires `next dev` + headless browser; forbidden by Brief memory constraint | not run |
| Docs check | `projects_workflow` `docs.check` | Refused by 876 Projects MCP (`Supply project or set PROJECTS_PROJECT_ID`; with `project: "PROJ"`, `project is outside the authorized scope`). Phase 8 covers documentation | not run (876 MCP refusal) |

## Deviations and follow-up actions

- **Memory-constrained verification:** Per the Brief override, `tsc`, `next build`, `next dev`, `eslint`, multi-file `vitest`, and Playwright screenshots were not run on this host (swap 4095/4095 MB used). Before committing Phase 3, the orchestrator should run `pnpm typecheck` (or `tsc --noEmit`), `pnpm lint`, and scoped `pnpm test:web` (including `agents-page.fleet.test.tsx`, `agents-page.users.test.tsx`, `delivery-report-view.test.tsx`, and the copied `src/design-system/{data,layout,navigation}` tests) on a host with sufficient memory, plus capture the 28 Playwright screenshots into `plans/console-design-system/reports/03-screenshots/`.
- **Hosted extension modules:** `src/features/customers/` and `src/features/delivery-library/` (rendered under `/x/customers` and `/x/delivery-library`) were left untouched by both workers and still have local `<form method="get">` filter rows; confirm whether hosted extensions should move onto `ResourceToolbar` in a follow-up.
- **876 Projects session tracking:** `projects_context` attached this execution to standing Issue `INV-235` Run 5 instead of `PROJ-242`'s Run, and `Project`/`Run` sections returned unauthorized for the delegated credential.
- **Documentation:** Phase 8 (`08-documentation.md`) covers publishing 876 Projects documentation for the new design system modules.
