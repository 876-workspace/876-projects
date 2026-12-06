# Active status default and status header on the list pages

Project: PROJ
Issue: PROJ-664
Goal: Workflow automation in Projects

Owner, 2026-12-06: the Issues page is the standard. A project's work page and the main list pages open on Active and use the Issues status header. No deploy yet; this merges in its own pull request.

## Summary

`/issues` resolves its status view with `resolveListView('issues.status', params.status, ISSUE_STATUS_VIEWS, 'active')` and renders `IssueFilterBar` with `statusInHeading` and `defaultStatus="active"`. The project work page `src/app/(app)/projects/[projectId]/issues/page.tsx` applies no status filter, so it shows Done work. Other list pages have their own defaults.

## Order

This work starts after PROJ-663 (phone layout of the same list pages) is merged or its branch is available, because both edit the same pages. The branch is cut from `feat/list-pages-phone-layout`; rebase it on main after PROJ-663 merges.

## Phases

| Phase | Brief |
| --- | --- |
| 1 Active default and status header on the list pages | 01 |

## Out of scope

The Issues page itself, desktop layout changes beyond the header, deploying.

## Checks

Scoped page tests for each page touched. No deploy.
