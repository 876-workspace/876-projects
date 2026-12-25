# Data table settings and column controls

Issue: PROJ-1297 · Plan: Console interface standard in Projects, Phase 5 · Report: `reports/05-table-controls.md`

## Objective

`src/design-system/data/data-table.tsx` becomes the one record table, with Console's look and the full table controls. Follow D07.

## Check first

- Console's own `data-table.tsx` (372 lines) has the look but not the controls. Its column header already has the `view` menu. The controls are in Shared UI `components/data-table.tsx` (1,048 lines), `components/data-table-settings.tsx`, `components/data-table-action-bar.tsx` and `views/table-view.ts`. Combine the two.
- `getRowHref`, `getRowProps`, `onRowContextMenu`, `onRowFocus`, `caption` and `showFooter` are used by Issues and Runs today.

## Scope

`src/design-system/data/data-table*.tsx`, `table.tsx`, `table-density.ts`, new `data-table-settings.tsx`, `data-table-action-bar.tsx` and `table-view.ts` in the same folder, `src/components/patterns/density-control.tsx`, and the table rules in `theme/components.css`. Phase 4 owns `views/`.

## Requirements

### 1. Properties

| Property | Behaviour |
| --- | --- |
| `tableSettings` | The gear at the right end of the header row. Shows on header hover, and stays visible with a dot when the display differs from the view |
| `sortingMode`, `sorting`, `onSortingChange` | `server` reports header clicks and never reorders rows. `client` is for complete, unpaged data only |
| `columnControls` | Order, widths and pinned columns, controlled |
| `wrapText`, `density` | From the view |
| `groups`, `collapsedGroups`, `onToggleGroupCollapse` | Sections with the server's count for each group |
| `bulkActions`, `selectionKey` | Floating bar: "3 selected", actions, clear. Selection resets when the query changes and stays on a refetch |
| `getRowHref`, `getRowProps`, `onRowContextMenu`, `onRowFocus`, `caption`, `phoneRow` | As today |
| `footerSummary` | A summary row under the table; Runs uses it |

Remove `variant`, `numberedRows`, `rowNumberOffset`, `densityPreference`, `phoneLayout` and the inferred phone rows once callers have `phoneRow`. If a caller still needs one of them, leave that property and name the caller and the phase that removes it. Issues and Runs keep `variant="grid"` until Phases 6 and 8.

### 2. Column header

Take Console `data-table-column-header.tsx`. Its menu: Sort ascending, Sort descending, Clear sort, Filter by this field, Group by this field, Pin to left or Unpin, Move left, Move right, Hide field. The label toggles sorting. The sort arrow shows whenever a column is sorted. Keep the Projects `icon` and `align` options.

### 3. Resize, order and pinning

- Drag the right edge to resize; double-click resets. The handle also works with the arrow keys.
- Drag a header to move the column.
- The first column is pinned by default. Pinned cells and the header are opaque and sit above other cells on both stripe colours.
- A table wider than its card scrolls inside the card. The page never scrolls sideways.

### 4. Skeleton

`DataTableSkeleton` takes the resource and the active column IDs, so the skeleton and the table show the same columns and widths. Keep the present `columns` property for tables without a view.

### 5. Settings

The gear opens Fields (search, checkbox, drag handle, Show all, Reset to view), Row height, Wrap long text, Group by, Sort (up to three) and, where `onExport` is given, Export CSV. On a phone it is a bottom sheet.

### 6. Gallery

Extend the lists section of `/dev/adaptive` with a table on fixture data showing every control.

## Out of scope

Moving real pages.

## Verification

- Tests: server sorting does not reorder rows; selection clears on a new query and stays on a refetch; the last visible field cannot be hidden; a pinned column keeps its left offset after a resize
- Existing `data-table` tests updated, with the reason where one changes
- Keyboard: reach the gear, a column menu and a resize handle without a mouse
- Screenshots: default, wide with a pinned column scrolled, grouped, selected, settings open, light and dark
