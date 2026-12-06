# Active default and status header on the list pages

Issue: PROJ-664 · Plan: Active status default and status header on the list pages, Phase 1 · Worker: Neon high

## Objective

A project's work page, and every main list page, opens on Active and shows the same status header as `/issues`.

## Where you work

The worktree your launcher gave you, branch `feat/list-pages-active-default` (cut from `feat/list-pages-phone-layout`). Edit the list pages and their data components, tests and the report. Do not edit `src/app/(app)/issues/(list)/page.tsx` or `src/features/home/`. Do not commit.

## Current code

- The standard: `src/app/(app)/issues/(list)/page.tsx` defines `ISSUE_STATUS_VIEWS` (line ~44, `active` first), calls `resolveListView('issues.status', params.status, ISSUE_STATUS_VIEWS, 'active')` (line ~76), converts it to `statusIds` for the query (about line 95: `active` means categories `backlog`, `unstarted`, `started`), and passes `statusInHeading` and `defaultStatus="active"` to `IssueFilterBar` (line ~209).
- `src/features/projects/components/issue-filter-bar.tsx` implements the header (`statusInHeading`, `defaultStatus`; defaults to `all` unless `action === '/board'`).
- `resolveListView` lives in `src/lib/personalization/list-view.ts`. It is already used by `src/app/(app)/goals/page.tsx`, `src/app/(app)/projects/(list)/page.tsx`, `src/app/(app)/projects/[projectId]/decisions/page.tsx`, `src/app/(app)/projects/[projectId]/plans/page.tsx` and `src/features/initiatives/initiatives-data.tsx`; read each to see its default and options.
- The bug: `src/app/(app)/projects/[projectId]/issues/page.tsx` builds `baseQuery` with no status filter, so Done work shows. It uses `ProjectWorkTabs` and `IssuesGridControlsProvider`.

## Requirements

1. Project work page: resolve the status view with `resolveListView('project-issues.status', search.status, ISSUE_STATUS_VIEWS, 'active')`, map it to `statusIds` exactly as `/issues` does (reuse or extract the helper rather than copying it), and render the same status header. Keep the existing saved views, team and priority filters and paging; carry the status in `pagingParams` and links.
2. Main list pages: for each of Projects, Goals, Initiatives, Cycles, Plans, Decisions, Task lists, Teams, Labels and any other main list found, make Active the default and offer the same status header control, with the status views that apply to that resource (for example open and closed for goals). Where a page already has a default, change it to Active unless Active has no meaning for that resource, and say so in the report.
3. An explicit status in the URL wins. The choice persists as on `/issues` (same preference key pattern per page).
4. Share code: extract the status-view to `statusIds` mapping used by `/issues` into one helper under `src/features/projects/` and use it from both pages. Do not duplicate it.
5. Pages that PROJ-663 moved onto `DataTable` keep that layout.

## Tests

One test per page asserting the default status, that an explicit status wins, and (for the project work page) that Done work is not requested by default. Run only the tests of files you changed. No repository-wide typecheck or full suite.

## Out of scope

The Issues page itself, new status categories, deploying.

## Report

Write `plans/list-pages-active-default/reports/01-active-default-and-status-header-on-the-list-pages.md` with Summary, Changes (page by page), Changed files, Verification, Deviations and pages where Active does not apply.
