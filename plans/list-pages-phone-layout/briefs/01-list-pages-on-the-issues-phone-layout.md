# List pages on the Issues phone layout

Issue: PROJ-663 · Plan: Mobile layout of the Projects, Cycles, Goals and Initiatives list pages, Phase 1 · Worker: Neon high

## Objective

The Projects, Cycles, Goals and Initiatives list pages, and any other list page built on the plain table pattern, look and behave on a phone like the Issues page, and are unchanged on desktop.

## Where you work

The worktree your launcher gave you, branch `feat/list-pages-phone-layout`. Edit only list page components and their tests, plus the report. Do not edit `issues-grid.tsx`, `runs-grid.tsx` or `data-table.tsx` unless a small shared fix is unavoidable; if so, say why in the report. Do not commit. Other workers edit the Home page files; do not touch `src/features/home/`.

## Current code

- The model: `src/features/projects/components/issues-grid.tsx` builds `ColumnDef`s whose `meta` is a `DataTableColumnMeta` with `mobile: 'primary' | 'meta' | 'trailing' | 'hidden'` (see lines ~300 to 620), rendered by `src/design-system/data/data-table.tsx`. Read `data-table.tsx` to see how each role is laid out on a phone (primary line, meta line, trailing slot, hidden).
- The pages to convert use a plain `Table` with `data-phone="table"` and `RecordTableRow` (`src/components/patterns/record-table-row.tsx`): `src/features/projects/components/cycle-list-data.tsx` (242 lines), `goal-list-data.tsx` (330 lines), and the list components behind `src/app/(app)/projects/(list)/page.tsx` and `src/app/(app)/initiatives/page.tsx`. `record-list.tsx` (`ProjectsRecordList`) serves custom module pages and is also a candidate.
- Find every other `data-phone="table"` use (search the repo) and treat the list pages among them as in scope: Task lists, Teams, Labels, Docs lists, Customers lists. Leave detail pages and settings tables alone.

## Requirements

1. For each list page, define columns with phone roles: the name or title is `primary`; status, dates and counts that fit one line are `meta`; one status badge or progress value is `trailing`; the rest are `hidden` on a phone.
2. Render through `DataTable` as Issues does, keeping each page's row link, empty state, sorting and filters, and the desktop columns and widths.
3. Server components that fetch data keep fetching on the server; pass rows to a small client component that owns the `DataTable` if the table needs the client, as `IssuesGrid` does.
4. Check each page at a phone width and a desktop width through its component test (render and assert the roles and links); do not add screenshots.
5. If a page does not fit the pattern (for example it is a card grid), leave it and list it in the report with the reason.

## Tests

Update or add one test per converted page asserting the link, the primary text and the empty state. Run only the tests of the files you changed. Do not run the whole suite or a repository-wide typecheck.

## Out of scope

The Issues and Runs pages, detail pages, desktop restyling, deploying.

## Report

Write `plans/list-pages-phone-layout/reports/01-list-pages-on-the-issues-phone-layout.md` with Summary, Changes (page by page), Changed files, Verification, Deviations, and the list of pages left unchanged with reasons.
