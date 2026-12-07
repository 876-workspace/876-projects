# List pages on the Issues phone layout

Brief: `01-list-pages-on-the-issues-phone-layout` (`impbrf_01a24dbd09fd7654bffc5c243b1a7600`)
Issue: `PROJ-663`
Execution: `agex_01a24dbd196c76ad8079c6ffb7c43a6c`

## Summary / Outcome

Completed. Eleven plain-table list pages (Projects, Cycles, Goals, Initiatives, Custom Module Records, Inbox/Captures, Labels, Docs Coverage/Readiness, Customers, Engagements, Run Reports, and Time Entries) now render through the shared `DataTable` (`src/design-system/data/data-table.tsx`) with explicit `DataTableColumnMeta` mobile roles (`primary`, `meta`, `trailing`, `hidden`), matching the Issues phone layout while preserving desktop columns, density, filters, pagination, row links, and empty states. No changes were needed to `issues-grid.tsx`, `runs-grid.tsx`, `data-table.tsx`, or `src/features/home/`.

## Work performed

1. Audited `src/design-system/data/data-table.tsx`, `src/design-system/theme/phone.css`, `src/features/projects/components/issues-grid.tsx`, every `data-phone="table"` occurrence, and every plain `<Table>`/`RecordTableRow` list page across `src/`.
2. Converted all plain-table list pages to `DataTable` with `DataTableColumnMeta` phone roles (`primary`, `meta`, `trailing`, `hidden`). Server components continue fetching on the server and pass plain serializable row objects into small client `*Table` components owning `DataTable`.
3. Updated existing component tests and added new component tests so every converted list page verifies both desktop `<table>` rendering and phone `[data-slot="data-table-rows"]` roles, links, and empty states.
4. Formatted and linted only the changed/added files with Prettier and ESLint, and ran all 14 scoped Vitest test files.

## Changes (page by page)

- **Projects (`/projects`)** — `src/features/projects/portfolio/projects-portfolio-view.tsx`:
  - Replaced plain `<Table density={density}>` + `RecordTableRow` in list layout with `DataTable` (board layout untouched).
  - Phone roles: `Project` (`primary`, mark + link), `Lead` (`meta`), `Work progress` (`trailing`), `Open work` (`hidden`).
  - Kept group cards, density preference, filter bar, row navigation, and empty states.
- **Cycles (`/cycles`)** — `src/features/projects/components/cycle-list-data.tsx` + `cycle-list-table.tsx`:
  - Kept server data loading and column folding (`foldProject`, `foldStatus`) in `CycleListData`; moved rendering to client `CycleListTable` backed by `DataTable`, removing the duplicate hand-rolled mobile `<ul>`.
  - Phone roles: `Cycle` (`primary`), `Project` (`meta`, when not folded), `Status` (`trailing`, when not folded), `Dates` (`meta`), `Progress` (`trailing` when `foldStatus` else `meta`).
- **Goals (`/goals`)** — `src/features/projects/components/goal-list-data.tsx` + `goal-list-table.tsx`:
  - Kept server data loading, `GoalFilterBar`, and column folding (`foldProject`, `foldStatus`, `hasTarget`) in `GoalListData`; moved rendering to client `GoalListTable` backed by `DataTable`, removing the duplicate hand-rolled mobile `<ul>`.
  - Phone roles: `Goal` (`primary`, link + muted summary/key), `Project` (`meta`), `Status` (`trailing`), `Owner` (`meta`, empty accessor when unassigned so `DataTable` omits noise on phone), `Target` (`meta`).
- **Initiatives (`/initiatives`)** — `src/features/initiatives/initiative-list.tsx` + `initiative-list-table.tsx`:
  - Kept `InitiativeList` server-compatible (converting `ReadonlyMap` rollups to serializable rows) and delegated per-group tables to client `InitiativeListTable` backed by `DataTable`, replacing the separate `sm:hidden` mobile card list.
  - Phone roles: `Initiative` (`primary`), `Health` (`trailing`, when not folded), `Status` (`trailing` when `foldHealth` else `meta`, when not folded), `Progress` (`trailing` when both `foldHealth` and `foldStatus` else `meta`), `Owner` (`meta`), `Target` (`meta`), `Priority` (`hidden`), `Lead Team` (`hidden`).
- **Custom Module Records (`/m/[moduleKey]`, `/projects/[projectId]/m/[moduleKey]`)** — `src/features/projects/components/record-list.tsx`:
  - Converted `ProjectsRecordList` to a client `DataTable` keeping dynamic columns (up to 4), status badges, row click navigation, and empty state.
  - Phone roles: `Title` (`primary`), `Status` (`trailing`), first dynamic field (`meta`), remaining dynamic fields (`hidden`), `Updated` (`meta`).
- **Inbox / Captures (`/inbox`)** — `src/features/projects/components/captures-data.tsx` + `captures-table.tsx`:
  - Kept server data loading in `CapturesData`; extracted client `CapturesTable` backed by `DataTable`, removing `<Table data-phone="table">` and the duplicate `md:hidden` list.
  - Phone roles: `Idea` (`primary`, title + inline `DevelopCapture` action), `Status` (`trailing`, when not folded), `Project hint` (`meta`).
- **Labels (`/labels`)** — `src/features/projects/components/labels-table.tsx`:
  - Converted `ProjectsLabelsTable` to client `DataTable` over flattened ungrouped + grouped/indented label rows, keeping `LabelGroupSelect` on desktop and empty state.
  - Phone roles: `Label` (`primary`), `Color` (`meta`), `Description` (`meta`), `Group` (`hidden`).
- **Docs Coverage / Readiness (`/projects/[projectId]/docs/maintain`)** — `src/features/projects/docs/project-docs-readiness.tsx`:
  - Replaced plain `<Table>` + `RecordTableRow` with `DataTable`, preserving readiness tabs, column folding, row navigation, and `caption`-free markup.
  - Phone roles: `Page` (`primary`), `Product` (`meta`), `Doc set` (`meta`), `State` (`trailing`, when not folded), `Changed by` (`hidden`), `Updated` (`meta`).
- **Customers (`/x/customers`)** — `src/features/customers/customers/customers-list-view.tsx` + `customers-list-table.tsx`:
  - Replaced raw `<table>` with client `CustomersListTable` backed by `DataTable`, preserving search/status filters, `data-testid="customers-table"`, and `data-testid="customers-empty"`.
  - Phone roles: `Customer` (`primary`), `Type` (`meta`), `Engagements` (`meta`), `Status` (`trailing`), `Primary contact` (`hidden`), `Projects` (`hidden`).
- **Engagements (`/x/customers/engagements`)** — `src/features/customers/customers/engagements-list-view.tsx` + `engagements-list-table.tsx`:
  - Replaced raw `<table>` with client `EngagementsListTable` backed by `DataTable`, preserving filters, create form, `data-testid="engagements-table"`, and `data-testid="engagements-empty"`.
  - Phone roles: `Engagement` (`primary`), `Customer` (`meta`), `Type` (`meta`), `Status` (`trailing`), `Target end` (`hidden`), `Warranty` (`hidden`), `Projects` (`hidden`).
- **Run Reports (`/reports/runs`)** — `src/features/delivery/components/report-library-data.tsx` + `report-library-table.tsx`:
  - Kept server fetching and pagination in `ReportLibraryData`; extracted client `ReportLibraryTable` backed by `DataTable`.
  - Phone roles: `Report` (`primary`), `Result` (`trailing`), `Agent` (`meta`), `Submitted` (`meta`), `Kind` (`hidden`), `Status` (`hidden`).
- **Time Entries (`/time`, `/projects/[projectId]/time`)** — `src/features/time/components/projects-time-entry-table.tsx`:
  - Replaced plain `<Table density={density}>` with `DataTable` wired to `density` and controlled `columnVisibility` from the existing `Columns` dropdown, preserving row actions and empty state.
  - Phone roles: `Context` (`primary`), `Date` (`meta`), `Duration` (`meta`), `Status` (`trailing`), `Actions` (`trailing`), `Time` (`hidden`), `Worker` (`hidden`).

## How it works now

Every converted list page renders one shared `DataTable` definition:
- On desktop (`md` and up), `DataTable` renders the standard design-system `<Table>` with the exact existing headers, cell formatting, widths, density, and row navigation.
- Below `md`, `DataTable` hides the desktop table (`max-md:hidden`) and renders `[data-slot="data-table-rows"]` (`md:hidden`) using `.ds-mrow` rows: `.ds-mrow-lead` (primary title/link stretched across the row tap target), `.ds-mrow-meta` (up to two non-empty metadata values joined by middots, auto-indented under avatars/marks), `.ds-mrow-trailing` (single status badge or progress indicator), and `.ds-mrow-chevron`.

## Changed files

Modified:
- `src/features/projects/portfolio/projects-portfolio-view.tsx`
- `src/features/projects/portfolio/projects-portfolio-view.test.tsx`
- `src/features/projects/components/cycle-list-data.tsx`
- `src/features/projects/components/cycle-list-data.test.tsx`
- `src/features/projects/components/goal-list-data.tsx`
- `src/features/projects/components/goal-list-data.test.tsx`
- `src/features/initiatives/initiative-list.tsx`
- `src/features/initiatives/initiative-list.test.tsx`
- `src/features/projects/components/record-list.tsx`
- `src/features/projects/components/captures-data.tsx`
- `src/features/projects/components/labels-table.tsx`
- `src/features/projects/components/labels-table.test.tsx`
- `src/features/projects/docs/project-docs-readiness.tsx`
- `src/features/projects/docs/project-docs-readiness.test.tsx`
- `src/features/customers/customers/customers-list-view.tsx`
- `src/features/customers/customers/engagements-list-view.tsx`
- `src/features/delivery/components/report-library-data.tsx`
- `src/features/delivery/components/report-library-data.test.tsx`
- `src/features/time/components/projects-time-entry-table.tsx`
- `src/features/time/components/time-entries-panel.test.tsx`
- `src/features/time/components/my-time-data.test.tsx`
- `src/features/time/components/project-time-data.test.tsx`

Added:
- `src/features/projects/components/cycle-list-table.tsx`
- `src/features/projects/components/goal-list-table.tsx`
- `src/features/initiatives/initiative-list-table.tsx`
- `src/features/projects/components/record-list.test.tsx`
- `src/features/projects/components/captures-table.tsx`
- `src/features/projects/components/captures-data.test.tsx`
- `src/features/customers/customers/customers-list-table.tsx`
- `src/features/customers/customers/customers-list-view.test.tsx`
- `src/features/customers/customers/engagements-list-table.tsx`
- `src/features/customers/customers/engagements-list-view.test.tsx`
- `src/features/delivery/components/report-library-table.tsx`
- `plans/list-pages-phone-layout/reports/01-list-pages-on-the-issues-phone-layout.md`

## Pages left unchanged (with reasons)

- **AI Delivery report (`src/features/reports/components/ai-delivery-data.tsx`, `UsageTable`)**: Has `data-phone="table"`, but it is an analytics/usage breakdown report table with 6 numeric metric columns and custom responsive metric rows inside a report page, not a record list page.
- **Docs hub (`/docs`, `/projects/[projectId]/docs` — `DocsHubData`, `DocsProjectBlock`)**: Renders responsive card grids (`CardGrid`), not a table.
- **Task lists (`src/app/(app)/task-lists/`, `src/features/projects/components/work-breakdown.tsx`)**: No standalone Task lists index route exists (only `/task-lists/new` and `/task-lists/[taskListId]/edit`); task lists are rendered inside the collapsible work-breakdown panel on Project detail pages (out of scope).
- **Teams (`/settings/teams`, `/teams/[teamId]/cycles`)**: `/settings/teams` is a Settings page (out of scope) and renders a `<ul>` list rather than a table. `/teams/[teamId]/cycles` (`TeamCyclesView`) renders stacked cycle cards with `<progress>` bars and nested issue lists, not a table.
- **Plans (`/projects/[projectId]/plans` and `src/features/collaboration/components/plans-data.tsx`)**: `/projects/[projectId]/plans` renders `ProjectPlanTabView` (cards, not a table); `PlansData` is only mounted on the Goal detail page (`src/app/(app)/goals/[goalId]/_components/goal-detail-data.tsx`, out of scope).
- **Project Releases & Verification tabs (`/projects/[projectId]/releases`, `/projects/[projectId]/verification`)**: Project detail sub-tabs (`releases-view.tsx` also includes inline expandable readiness detail panels and compare checkboxes inside table cells).
- **Settings tables (`/settings/users`, `/settings/automation`, `/settings/webhooks`, `/settings/imports`, `/settings/custom-modules`, `/settings/shared-rules`, `/settings/capacity`)**: Explicitly out of scope per Brief ("Leave detail pages and settings tables alone").
- **Unmounted legacy list components (`src/features/projects/project-list.tsx`, `src/features/projects/labels-list.tsx`, `src/features/custom-modules/record-list.tsx`)**: Not mounted by any route under `src/app/(app)/` (kept only for unit tests / shared helper re-exports).
- **Issues and Runs lists (`issues-grid.tsx`, `runs-grid.tsx`)**: Already on `DataTable` and explicitly out of scope.
- **Home (`src/features/home/`)**: Owned by other workers and untouched.

## Verification

| Check | Command | Result | Status |
| --- | --- | --- | --- |
| Scoped component tests (14 files, 67 tests) | `pnpm test:web src/features/projects/portfolio/projects-portfolio-view.test.tsx src/features/projects/components/cycle-list-data.test.tsx src/features/projects/components/goal-list-data.test.tsx src/features/initiatives/initiative-list.test.tsx src/features/projects/components/record-list.test.tsx src/features/projects/components/captures-data.test.tsx src/features/projects/components/labels-table.test.tsx src/features/projects/docs/project-docs-readiness.test.tsx src/features/customers/customers/customers-list-view.test.tsx src/features/customers/customers/engagements-list-view.test.tsx src/features/delivery/components/report-library-data.test.tsx src/features/time/components/time-entries-panel.test.tsx src/features/time/components/my-time-data.test.tsx src/features/time/components/project-time-data.test.tsx` | 14 passed (14), 67 passed (67) | Observed |
| Scoped formatting & lint (33 changed/added files) | `pnpm exec prettier --write <changed files> && pnpm exec eslint <changed files>` | 0 errors, 0 warnings | Observed |
| Full test suite / repo-wide typecheck | — | — | Not run (explicitly prohibited by Brief) |
| Docs check (`docs.check` MCP workflow) | `projects_workflow(name: "docs.check", input: { project: "PROJ", paths: [...] })` | Refused: `You may not check docs: project is outside the authorized scope.` (`projects_context` predicted no docs requirements for these UI layout paths.) | Could not run here (876 credential scope) |

## Deviations & notes

- **`src/features/delivery/components/report-library-data.test.tsx`**: Updated the pre-existing `next/navigation` mock to include `usePathname` and `useSearchParams` (required by `DataTablePagination`) and queried the pagination anchor by its `role="button"` attribute so the existing test passes.
- **876 MCP limitations**: `projects_context` returned `Project: Unavailable` and `Run: Unavailable` under the delegated credential, and `docs.check` returned `project is outside the authorized scope`. No API, SDK, or schema contracts changed; changes are strictly frontend list presentation.

## Not done

- No git commit or push (per Brief instructions).
- Full test suite and repository-wide typecheck were intentionally not run per Brief instructions.

## Review fixes

Brief: `mobile-layout-of-the-projects-cycles-goals-and-i-248c6741cb` (`impbrf_01a24de952f47731bed694248c6741cb`)
Execution: `agex_01a24de952f47731bed694248c6741cd`

### What changed

1. **Desktop `RecordTableRow` behaviour via `DataTable` `getRowHref`**:
   - Extended `RecordTableRow` (`src/components/patterns/record-table-row.tsx`) to pass through extra `<tr>` attributes and compose row event handlers while preserving `data-record-row`, focus/keyboard navigation (`Tab`, `Enter`, `ArrowUp`/`ArrowDown`/`j`/`k`), modifier/middle-click new-tab open, interactive-child and text-selection guards, and last-viewed highlight.
   - Added optional `getRowHref?: (row: TData) => string | undefined` to `DataTable` (`src/design-system/data/data-table.tsx`). When it returns a URL, desktop rows render `<RecordTableRow href={...}>` (forwarding `className`, selected state, `onRowContextMenu`, `onRowFocus`, and `getRowProps`) without attaching `onRowClick`.
   - Switched the six list pages that previously used `RecordTableRow` to `getRowHref` and removed dead `useRouter` / `stopPropagation` code where applicable:
     - `src/features/projects/portfolio/projects-portfolio-view.tsx`
     - `src/features/projects/components/cycle-list-table.tsx`
     - `src/features/projects/components/goal-list-table.tsx`
     - `src/features/initiatives/initiative-list-table.tsx`
     - `src/features/projects/docs/project-docs-readiness.tsx` (kept `onRowClick` guarded to `!row.pageKey` so phone rows without a lead link still navigate to `base`)
     - `src/features/delivery/components/report-library-table.tsx`
   - Left Issues and Runs untouched.
2. **Time entries (`src/features/time/components/projects-time-entry-table.tsx`)**:
   - Removed `onRowClick`, unused `useRouter`, and dead `stopPropagation` handlers while keeping the Context link so portal-rendered row menu actions (`Edit`, `Clone`, `Delete`) no longer trigger row navigation.
3. **Labels (`src/features/projects/components/labels-table.tsx`, `src/design-system/theme/phone.css`)**:
   - Changed the `group` column from `mobile: 'hidden'` to `mobile: 'trailing'`, wrapped group-row dashes in `<span className="max-md:hidden">—</span>` so group rows render no dash on phones, and added `select` to `.ds-mrow-trailing :is(...)` in `src/design-system/theme/phone.css` so `NativeSelect` remains tappable (`pointer-events: auto`) on phones.
4. **`InitiativeList` cleanup (`src/features/initiatives/initiative-list.tsx`, `src/features/initiatives/initiatives-data.tsx`, `src/features/initiatives/initiative-list.test.tsx`)**:
   - Removed unused `latestUpdate` and `now` props from `InitiativeListProps`, removed them from the `InitiativesData` call site and tests, and deleted the `projects.initiatives.updates.list` N+1 fetch that only fed `latestUpdate`.
5. **Tests added/updated**:
   - `src/design-system/data/data-table.test.tsx`: added `getRowHref` tests covering `Enter` navigation (without firing `onRowClick`), `Ctrl`-click opening a new tab, clicking an inner button without navigating, and `getRowProps` / `onRowFocus` / `onRowContextMenu` pass-through.
   - `src/features/time/components/time-entries-panel.test.tsx`: added a test verifying choosing a row menu item (`Delete`) does not navigate and tightened `Edit` to assert a single `router.push` call.
   - `src/features/projects/components/labels-table.test.tsx`: added a `canEdit` test verifying the group selector renders in `.ds-mrow-trailing` on non-group phone rows and group-row dashes are hidden on phone (`max-md:hidden`).
   - `src/features/projects/docs/project-docs-readiness.test.tsx`: added a test verifying phone rows without a `pageKey` still navigate to `base` on click.
   - `src/features/initiatives/initiative-list.test.tsx`: removed unused `NOW`, `latestUpdate`, and `now`.

### Check results

| Check | Command | Result | Status |
| --- | --- | --- | --- |
| Targeted Vitest suite (10 files, 66 tests) | `npx vitest run --config vitest.config.ts --maxWorkers=1 src/design-system/data/data-table.test.tsx src/features/projects/portfolio/projects-portfolio-view.test.tsx src/features/projects/components/cycle-list-data.test.tsx src/features/projects/components/goal-list-data.test.tsx src/features/initiatives/initiative-list.test.tsx src/features/initiatives/initiatives-data.test.tsx src/features/projects/docs/project-docs-readiness.test.tsx src/features/delivery/components/report-library-data.test.tsx src/features/time/components/time-entries-panel.test.tsx src/features/projects/components/labels-table.test.tsx` | 10 passed (10), 66 passed (66) | Observed |
| Post-format DataTable Vitest check (1 file, 12 tests) | `npx vitest run --config vitest.config.ts --maxWorkers=1 src/design-system/data/data-table.test.tsx` | 1 passed (1), 12 passed (12) | Observed |
| Scoped Prettier (18 changed files) | `pnpm exec prettier --write <18 changed files>` | Exited 0 (`src/design-system/data/data-table.tsx` formatted, 17 unchanged) | Observed |
| Scoped ESLint (17 changed TS/TSX files, run in 3 batches due to ~476 MiB available RAM) | `npx eslint <changed TS/TSX files>` (3 batches of 5–6 files) | 0 errors, 0 warnings across all 17 files | Observed |
| Full test suite / repo-wide typecheck | — | — | Not run (prohibited by Brief) |
| Docs check (`docs.check` MCP workflow) | `projects_workflow(name: "docs.check", input: { project: "PROJ", paths: [...] })` | Refused: `You may not check docs: project is outside the authorized scope.` (`projects_context` predicted no docs requirements.) | Could not run here (876 credential scope) |

---

Brief: `mobile-layout-of-the-projects-cycles-goals-and-i-6a3d476112` (`impbrf_01a24df29b1d730e9422eb6a3d476112`)
Execution: `agex_01a24df29b1e71148a0032e67fb624b8`

### Phone row lead-link audit & fix

1. **Audit of all `DataTable` lead cells (`mobile: 'primary'` or first column)**:
   - Checked all 15 `DataTable` call sites across `src/` (`projects-portfolio-view.tsx`, `cycle-list-table.tsx`, `goal-list-table.tsx`, `initiative-list-table.tsx`, `record-list.tsx`, `captures-table.tsx`, `labels-table.tsx`, `project-docs-readiness.tsx`, `customers-list-table.tsx`, `engagements-list-table.tsx`, `report-library-table.tsx`, `projects-time-entry-table.tsx`, `issues-grid.tsx`, `runs-grid.tsx`, and `report-table.tsx`).
   - Confirmed no row relies on a link inside `<p>` as its primary tap target, and `report-library-table.tsx` is the only converted (or existing) `DataTable` list page with more than one link in its lead cell (report title directly in `.ds-mrow-lead`, plus Issue key and Run links inside `<p>`).
2. **CSS fix (`src/design-system/theme/phone.css`)**:
   - Added `.ds-mrow-lead p a { position: relative; z-index: 1; }` and `.ds-mrow-lead p a::after { content: none; }` right after `.ds-mrow-lead a::after`. Tapping the phone row now opens the report via the primary title link's `::after` overlay, while the Issue and Run links inside `<p>` remain visible and independently tappable above it.
3. **Tests added/updated**:
   - Added `src/design-system/theme/phone-css.test.ts` pinning the `.ds-mrow-lead a::after`, `.ds-mrow-lead p a`, and `.ds-mrow-lead p a::after` rules and rule order.
   - Extended `src/features/delivery/components/report-library-data.test.tsx` to assert the primary report title link in `.ds-mrow-lead` is outside `<p>`, while the Issue (`PROJ-1`) and Run (`Attempt 2`) links render inside `<p>`.

### Check results (phone lead-link fix)

| Check | Command | Result | Status |
| --- | --- | --- | --- |
| Scoped Vitest tests (2 files, 4 tests) | `npx vitest run --config vitest.config.ts --maxWorkers=1 src/design-system/theme/phone-css.test.ts src/features/delivery/components/report-library-data.test.tsx` | 2 passed (2), 4 passed (4) | Observed |
| Scoped Prettier (3 changed code/test files) | `pnpm exec prettier --write src/design-system/theme/phone.css src/design-system/theme/phone-css.test.ts src/features/delivery/components/report-library-data.test.tsx` | Exited 0 (`phone-css.test.ts` formatted; `phone.css` and `report-library-data.test.tsx` unchanged) | Observed |
| Scoped ESLint (2 changed TS/TSX files) | `pnpm exec eslint src/design-system/theme/phone-css.test.ts src/features/delivery/components/report-library-data.test.tsx` | 0 errors, 0 warnings | Observed |
| Post-format Scoped Vitest re-run (2 files, 4 tests) | `npx vitest run --config vitest.config.ts --maxWorkers=1 src/design-system/theme/phone-css.test.ts src/features/delivery/components/report-library-data.test.tsx` | 2 passed (2), 4 passed (4) | Observed |
| Docs check (`docs.check` MCP workflow) | `projects_workflow(name: "docs.check", input: { project: "PROJ", paths: ["src/design-system/theme/phone.css", "src/design-system/theme/phone-css.test.ts", "src/features/delivery/components/report-library-data.test.tsx"] })` | Refused: `You may not check docs: project is outside the authorized scope.` (`projects_context` predicted no docs requirements.) | Could not run here (876 credential scope) |
