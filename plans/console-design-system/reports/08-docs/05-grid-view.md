---
unitKey: "ui-surface:./lists/grid-view"
kind: "ui-surface"
project: "PROJ"
title: "Runs and Issues grid view"
sidebarLabel: "Grid view"
summary: "Switch Runs and Issues lists between standard rows and a dense spreadsheet grid with a single toolbar, saved views and loaded-page summaries."
confidence: "observed"
sources:
  - path: "src/app/(app)/runs/page.tsx"
  - path: "src/app/(app)/issues/(list)/page.tsx"
  - path: "src/app/(app)/projects/[projectId]/issues/page.tsx"
  - path: "src/design-system/data/data-table.tsx"
  - path: "src/design-system/data/resource-toolbar.tsx"
  - path: "src/design-system/data/list-view-switcher.tsx"
  - path: "src/design-system/data/view-heading.tsx"
  - path: "src/features/delivery/components/runs-workspace.tsx"
  - path: "src/features/delivery/components/runs-grid.tsx"
  - path: "src/features/projects/components/issues-grid.tsx"
  - path: "src/features/projects/components/issues-grid-controls.tsx"
  - path: "src/features/projects/saved-views/saved-views-rail.tsx"
fields:
  sidebarLabel: "Grid view"
  purpose: "Lets readers switch Runs, organization Issues and project Issues between standard list rows and a dense spreadsheet grid inside a single unified toolbar. Readers can hide columns, group and sort records inline, jump between saved views and scan loaded-page sums without adding extra URL parameters."
  route: "/runs, /issues and /projects/[projectId]/issues (src/app/(app)/runs/page.tsx, src/app/(app)/issues/(list)/page.tsx, src/app/(app)/projects/[projectId]/issues/page.tsx)"
  audience:
    - "Authenticated organization members viewing delivery Runs or Issues"
    - "Project editors managing bulk Issue selection, saved views and display settings"
  regions:
    - name: "Single toolbar row"
      shows: "Interactive view heading on the left, list-or-grid switcher, search input, Hide fields, Filter, Group, Sort or Display menus and primary creation action on the right, plus one removable active filter chip row underneath."
    - name: "Saved views rail"
      shows: "Compact left-hand desktop rail beside the Issues grid listing default and saved views with optional quick search when six or more views exist."
    - name: "Dense spreadsheet grid"
      shows: "Sticky column headers with field icons, 1-based numbered rows, hairline cell borders, tone-coded status pills, agent or assignee chips, UTC timestamps, durations, real cost or estimate columns and inline group header rows."
    - name: "Loaded-page summary footer"
      shows: "Sticky bottom footer row reporting the loaded-page record count alongside loaded-page averages or sums (average duration, total cost, tokens and tasks on Runs; estimate sum and sub-issue sum on Issues)."
  actions:
    - control: "List and Grid view switcher"
      does: "Toggles between the standard list layout and the dense spreadsheet grid while saving the layout preference per route."
      feature: "ui-surface:./lists/grid-view"
    - control: "Hide fields menu"
      does: "Shows or hides optional columns on desktop while keeping core identifiers visible."
      feature: "ui-surface:./lists/grid-view"
    - control: "Filter menu and active filter chips"
      does: "Applies status, harness, project, team, priority or field filters and lets readers clear any active filter with one click."
      feature: "ui-surface:./lists/grid-view"
    - control: "Group and Sort controls"
      does: "Groups rows inline by status, project, agent, machine, owner or issue field and sorts rows by clicking column headers or menu choices."
      feature: "ui-surface:./lists/grid-view"
    - control: "Saved views rail and View heading"
      does: "Navigates between default views and saved views; the left rail appears beside the grid on wide screens while the View heading handles switching on narrower screens."
      feature: "ui-surface:./lists/grid-view"
  states:
    - state: "Loaded grid"
      shows: "Numbered rows with sticky headers, inline group dividers when grouped and a sticky footer clearly labelled as loaded-page totals."
    - state: "Unpriced or missing numeric values"
      shows: "Displays a dash for unpriced runs or unestimated issues and excludes blank cells from priced cost sums and averages."
    - state: "Filtered empty result"
      shows: "Renders the standard empty state inside the surface while keeping active filter chips visible so readers can clear filters."
    - state: "Phone viewport"
      shows: "Collapses the desktop grid below medium screen width into Console phone list rows with group headings and a phone summary footer."
---

## What it is for

The Runs list, organization Issues list and project Issues list pair Console's single-toolbar list pattern with a dense spreadsheet grid view. Use the standard list view for relaxed scanning and quick triage, or switch to the grid view when comparing durations, estimates, token counts, costs and ownership across many records at once.

List pages across Projects share one toolbar pattern: a view switcher heading on the left, compact filter, display and creation controls on the right, and a single row of removable filter chips directly underneath. Separate inline select bars and duplicate card-header filter forms are kept out of list screens.

## Layout

### Single toolbar row

Every list screen mounts one top toolbar:

- **Left**: the page title or interactive view-heading dropdown (`All`, `My`, `Created by me`, plus saved views).
- **Right**: the List/Grid view switcher, optional inline search, `Hide fields`, `Filter`, `Group` and `Sort` (or `Display` in list mode), the primary creation button and secondary navigation items inside the overflow menu.
- **Underneath**: one horizontal strip of removable active filter chips that appears only when filters are applied.

### Dense spreadsheet grid and saved views rail

In grid mode on desktop:

- **Saved views rail**: on organization Issues and project Issues at large desktop widths (`lg` and wider), a 224px left rail sits beside the grid and lists default and saved views (adding an inline view search input once six or more views are present).
- **Grid table**: starts with a 1-based row-number gutter (`#`), optional selection checkboxes on Issues, sticky column headers with field icons, tone-coded status pills, agent or assignee chips with brand icons or initials, UTC timestamps and tabular numeric columns.
- **Inline groups**: grouping inserts section rows directly inside the same table so columns stay aligned from top to bottom.
- **Loaded-page summary footer**: a sticky footer row summarises only the loaded page (`N runs (loaded page)` or `N issues (loaded page)`) with averages or sums for numeric fields that exist in Projects data—duration, priced cost, tokens and tasks on Runs; estimate points and sub-issues on Issues.

On phone viewports (below `48rem`), the grid automatically collapses into Console phone list rows with lead title, muted metadata line, trailing status badge, group headings and phone footer metrics.

## Actions

- **Switch between List and Grid**: use the view switcher in the toolbar. The choice is stored per screen in user view preferences so switching is immediate and does not alter shareable filter URLs.
- **Show or hide columns**: open `Hide fields` in grid mode to toggle optional columns (such as `Tasks` on Runs or display properties on Issues).
- **Group and sort**: group Runs by status, project, agent, machine or owner; sort by started time, duration, cost, tokens, title or status. On Issues, `Hide fields`, `Group` and `Sort` reuse the existing Issue display preferences and URL parameters.
- **Filter and clear**: apply criteria inside the single `Filter` popover and remove individual filters from the chip row below the toolbar.
- **Select Issues in bulk**: check rows in the Issues grid to trigger the same bulk selection toolbar available in list mode.

## States

- **Partial numeric data**: unpriced runs display `—` and are excluded from the priced cost sum; Issues omit token and cost columns because Issue records carry estimates and sub-issue counts rather than runtime usage.
- **Embedded session feeds**: when active agent sessions appear inside secondary panels (such as the bottom section of Issues), standalone filter bars are hidden so the page retains a single top toolbar.
- **Loading and empty states**: loading routes render typed column skeletons matching desktop tables and phone rows; empty lists display the standard Console empty block with recovery actions.

## How it's built

### Design-system primitives and preference storage

| File | Responsibility |
| --- | --- |
| `src/design-system/data/data-table.tsx` | `DataTable` with `variant="grid"`, `numberedRows`, `stickyHeader`, `showFooter`, `footerSummary`, `phoneFooterMetrics`, inline `groups`, controlled `columnVisibility` / `sorting` / `rowSelection` and automatic `.ds-mrow` phone fallback |
| `src/design-system/data/data-table-column-header.tsx` | `DataTableColumnHeader` with optional `icon` and `align` props |
| `src/design-system/data/list-view-switcher.tsx` | `ListViewSwitcher` (`['list', 'grid']`), `useStoredListView`, `ListViewPreferenceProvider` and `useListViewPreferenceContext` backed by `useViewPreferences` and `useSyncExternalStore` without extra URL query parameters |
| `src/design-system/data/resource-toolbar.tsx` & `src/design-system/data/view-heading.tsx` | Single-row page toolbar and interactive default/saved-view selector |
| `src/components/patterns/list-filter-menu.tsx` | `ListFilterMenu`, `UrlFilterMenu`, `UrlSearchControl`, `ListMenuButton`, `FilterField` and `ActiveFilterChips` unified across list routes (`/issues`, `/board`, `/projects`, `/runs`, `/agents`, `/goals`, `/cycles`, `/calendar`, `/reports/*`, `/settings/*`) |

### Route wiring and view preferences

| Route | View preference key | Feature modules |
| --- | --- | --- |
| `/runs` (`src/app/(app)/runs/page.tsx`) | `runs.layout` | `src/features/delivery/components/runs-workspace.tsx`, `runs-grid.tsx`, `runs-grid-model.ts` (`RUNS_GRID_COLUMNS`, `RUNS_GRID_GROUP_OPTIONS`, `RUNS_GRID_SORT_OPTIONS`, `buildRunsUsageQuery` clamped to 90 days) |
| `/issues` (`src/app/(app)/issues/(list)/page.tsx`) | `issues.layout` | `src/features/projects/components/issues-data.tsx`, `issues-grid.tsx`, `issues-grid-model.ts`, `issues-grid-controls.tsx`, `issue-filter-bar.tsx`, `src/features/projects/saved-views/saved-views-rail.tsx` |
| `/projects/[projectId]/issues` (`src/app/(app)/projects/[projectId]/issues/page.tsx`) | `project-issues.layout` | `src/features/projects/saved-views/project-work-tabs.tsx`, `work-filter.ts`, `saved-views-rail.tsx`, `issues-grid.tsx`, `issues-grid-controls.tsx` |

### Projects API data boundaries

- Runs cost and token columns read `projects.delivery.usage.summary` (`groupBy: 'run'`, 90-day window within the 366-day API limit) with fallback to `session.runtimeSummary.tokens`.
- Issues grid reuses `IssueDisplayState` (`?d=`, `?group=`, `?order=`, `ISSUE_DISPLAY_PROPERTIES`, `createIssueGroups`) and `IssueSelectionProvider` with zero extra query parameters.
- Tenant saved views on `/issues` apply `saved.filters` and populate both `ViewHeading` and `SavedViewsRail`.
