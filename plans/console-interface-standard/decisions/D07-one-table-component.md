# One table component

## Context

Projects has `design-system/data/data-table.tsx` (1,125 lines, with a separate `grid` variant), the unused `components/ui/components/data-table.tsx`, the plain `table.tsx` used directly in 30 files, and 25 feature files with their own `<table>`, not counting documentation content and exhibits. A saved-views side rail appears only in the grid layout of Issues.

## Decision

`design-system/data/data-table.tsx` is the one record table. It has Console's look and the controls of `@876/ui`'s `DataTable`: field settings, column menus, resize, pin, reorder, server sort, server groups, row selection and bulk actions.

The `grid` variant, row-number gutter, saved-views rail and list/grid switch on Issues and Runs are removed. Column controls, compact rows and wrapping cover what the grid did. The footer summary on Runs stays, as a `DataTable` option.

A plain `Table` remains for small fixed tables inside a record or form. Documentation content, exhibits, charts' screen-reader tables, the weekly time grid and the Gantt chart keep their own markup.

## Rationale

Two table designs on one page is the main reason Projects does not look like Console.

## Consequences

People who used the grid layout get the table. Their stored `issues.layout` choice is ignored and removed.
