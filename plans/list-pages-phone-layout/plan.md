# Mobile layout of the Projects, Cycles, Goals and Initiatives list pages

Project: PROJ
Issue: PROJ-663
Goal: Workflow automation in Projects

Owner, 2026-12-06: the Issues page looks great on a phone; the Projects, Cycles, Goals and similar list pages should be modeled after it. No deploy yet; this merges in its own pull request.

## Summary

Issues renders through the shared `DataTable` (`src/design-system/data/data-table.tsx`) with a phone role on each column (`meta.mobile`: `primary`, `meta`, `trailing`, `hidden`). The other list pages render a plain `Table` with `data-phone="table"`. Move them onto `DataTable` with the same roles.

## Phases

| Phase | Brief |
| --- | --- |
| 1 List pages on the Issues phone layout | 01 |

## Out of scope

The Issues page, the Runs grid (already uses `DataTable`), detail pages, the desktop layout.

## Checks

Scoped component tests for each page touched. No deploy.
