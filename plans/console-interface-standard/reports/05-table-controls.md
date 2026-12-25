# Report: Data table settings and column controls

Phase 5. Brief: `briefs/05-table-controls.md`.

## Summary

`src/design-system/data/data-table.tsx` is the one record table, with Console's look and the controls of Shared UI's table: column menus, resize, drag, pins, field settings, server sort, server groups, selection and bulk actions. A list on a view gets all of them from `viewTableProps`. No page moved.

## Changes

- A column's menu sorts, filters, groups, pins, moves and hides it. The last visible field cannot be hidden.
- Widths share the card's spare room until one is changed. Then each column keeps its width. Double-click or Home resets one; the arrow keys change it by 10 px.
- Pinned cells and the header are opaque over both stripes. A wide table scrolls inside its card.
- The gear sits at the end of the header row and carries a dot when the table differs from the view.
- A selection belongs to one query: it stays on a refetch and clears on a new query.
- Every row that opens a page can be opened with Enter and walked with the arrow keys. A press on a link or button inside a row is left to it.
- `DataTableSkeleton` takes a resource and its active columns. Usual widths are part of the resource's columns.
- `DataTablePagination` and `QuerySearchBar` use `starting_after` and `ending_before` (D08). No page uses either's default mode yet.
- The gallery's lists section has a table with every control.

## Changed files

| Area | Files |
| --- | --- |
| Table | `src/design-system/data/data-table*.ts*`, `table.tsx`, `table-view.tsx`, `theme/components.css` |
| Search and pager | `src/components/patterns/query-search-bar.tsx`, `data-table-pagination.tsx` |
| Column widths | `sdk/src/views/types/view.ts`, `sdk/src/views/resources/*.ts` |
| Callers | `issues-grid.tsx`, `runs-grid.tsx`, `report-table.tsx`: `sortingMode="server"` |
| Gallery | `src/app/dev/adaptive/_sections/{fixture-view.ts,table-demo.tsx,lists-section.tsx}`, `tests/ui/projects/adaptive/lists.spec.ts` |

## Verification

| Check | Result |
| --- | --- |
| Whole web suite (`vitest run`, two shards) | Pass: 945 files, 4,871 tests, before the gallery table was added |
| `vitest run` on `design-system/data`, `app/dev`, `reports`, `delivery`, `projects/components`, `components/patterns` | Pass: 139 files, 619 tests |
| `vitest run src/views` in `sdk` | Pass: 15 tests |
| `tsc --noEmit` for the web app | Pass |
| ESLint on changed files | Pass |
| Browser spec `tests/ui/projects/adaptive/lists.spec.ts` (keyboard, pinned column) | Not run: no browser may be started here |
| Screenshots | Not run, for the same reason |

Existing tests that changed: the stored density test went with `densityPreference`; the pager tests expect the new parameter names; the runs grid test reads the group row's new `data-slot`.

## Properties that stay for now

| Property | Caller | Removed in |
| --- | --- | --- |
| `variant="grid"`, `numberedRows` | `issues-grid.tsx`, `runs-grid.tsx` | Phases 6 and 8 |
| Guessed phone rows (`data-table-phone-rows.tsx`) | Customers, engagements, report library, initiatives, captures, cycles, goals, labels, module records, docs readiness, portfolio, time entries | Phases 7 to 10 |
| `phoneLayout="scroll"` | `features/reports/viewer/report-table.tsx` | Phase 10, with the guessed rows |

`rowNumberOffset`, `densityPreference`, `stickyHeader`, `scrollContainerClassName`, `onRowSelectionChange` and the unused `layout="grid"` cards are gone.

## Deviations

- The table keeps its own resize code instead of TanStack's, because pinned offsets must follow shared widths.
- The settings show a checkbox per field, as the Brief says. Console shows an eye and a plus.
- Group by offers relation fields too (assignee, project), because the API counts them.

## Known limitations

- The header does not stick while a long page scrolls, because the table scrolls sideways inside its card.

## Follow-up actions

- Run the browser spec and take the screenshots on a computer with a browser.
- Phase 2's page header broke 17 delivery library tests that call components as plain functions. They are fixed in Phase 2's branch.
