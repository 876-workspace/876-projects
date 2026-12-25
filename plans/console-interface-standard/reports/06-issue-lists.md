# Report: Issue lists on 876 Views

Phase 6. Brief: `briefs/06-issue-lists.md`.

## Summary

Every list of Issues runs on the same views, table and phone rows: the workspace list, `/board`, a project's Issues tab, and the Issues of a cycle, a goal and a label. The view, its filter and its sort run on the server. The older filter bar, JSON filter, grid and saved views folder are gone.

## Changes

- A view shows exactly what it says. The old page added `status=active` to every view (the defect in D05); the new one sends only the view's name and what the address adds.
- The page starts reading the first rows on the server, so the first paint has them. After an edit, `router.refresh()` brings new rows and counts in place.
- A list never falls back to unfiltered rows. An address that does not decode answers 400, or is left to the page, which says so.
- The project, team, goal, cycle and label of a list are a scope beside the view. No filter can leave it, and the counts use it too.
- Table, list and board are layouts of one view. `/board` is the Issues list that opens as a board, with the same views, filters and groups.
- Groups show the server's counts of all pages. A field with fixed choices, such as status or priority, also shows its empty groups.
- A Sub-issues button hides sub-issues with the condition "Parent is empty", which the server runs.
- Selection (X, Shift with the arrows or a click, Cmd+A, Escape), bulk edits, optimistic updates, the row menu and right click work in the table and the list. Phone rows open the same menu from their action sheet.
- Rows and cards show which agent works on an Issue.
- An Issue opened from a list keeps the list's view, filter, sort, search and record in its address. Next, Previous and Back use them, across pages of the list.
- A project's list offers the workspace's views and the project's own. A new view asks which of the two it is. Favourites, pins and the default are kept for each project.
- The cycle page shows every work item. It used to read the first 100 Issues and pick the cycle's out of them.
- The label page has a list of its Issues. A goal's list has Preview in each row's menu (`?issue=` as before).
- Links from Home, insights, My Work, the project and goal overviews and the start page setting open a named view with explicit conditions.

## Users of the old parts

| Part                        | Used by                                                                                   | Now                                                 |
| --------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `IssuesData`                | `issues/(list)/page.tsx`, `projects/[projectId]/issues/page.tsx`                          | `features/projects/issues/issues-list-data.tsx`     |
| `IssuesTable`, `IssuesGrid` | `IssuesCollectionView` in `issues-grid-controls.tsx`, `issue-foundation.browser.test.tsx` | `issues-table-layout.tsx`, `issues-list-layout.tsx` |
| `IssueFilterBar`            | `issues/(list)/page.tsx`, `board/page.tsx`                                                | `issues-section.tsx`                                |
| `BoardData`                 | `board/page.tsx`                                                                          | `issues-board-layout.tsx`                           |

## Changed files

| Area                                 | Files                                                                                                                                                                                             |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Issue lists                          | `src/features/projects/issues/**`                                                                                                                                                                 |
| Pages                                | `src/app/(app)/issues/(list)/**`, `board/page.tsx`, `projects/[projectId]/issues/**`, `cycles/[cycleId]`, `goals/[goalId]`, `labels/[labelId]`, `issues/[issueRef]/_components`                   |
| Shared list hooks, for Phases 7 to 9 | `src/lib/views/{serve-view-rows,view-list-request,use-projects-view-list,use-view-phone-loader,view-api,list-preference-key}.ts`                                                                  |
| Shared parts                         | `table-view.tsx`, `data-table.tsx`, `view-layout-switcher.tsx`, `view-heading-editor.tsx`, `resource-list/*`, `phone-list/use-phone-list-pages.ts`, `views/filter-utils.ts`                       |
| Web routes                           | `GET /api/issues`, `api/list-views/counts`                                                                                                                                                        |
| API                                  | `modules/issues/**`, `modules/list-views/**`, `modules/templates/**`, `modules/coordination/**`                                                                                                   |
| SDK                                  | `resources/issues.ts`, `list-views.ts`, `views/resources/issues.ts` (a Title column), `issue-filters.ts` deleted                                                                                  |
| Deleted                              | The files in section 5 of the Brief, plus `issues-data.tsx`, `board-data.tsx`, `issue-filters.ts`, `issue-display.ts`, `issue-grouping.ts`, `issue-page-cursor.ts`, `issue-collection-context.ts` |

`src/app/api/saved-views/` stays: the portfolio page uses it until Phase 7.

## Verification

| Check | Result |
| --- | --- |
| Whole web test suite | 4,833 pass, 2 fail: both tested old links and were rewritten |
| The two rewritten tests, all Issue lists, home, goals and shared list parts, after the last edit | Pass: 156 files, 780 tests |
| API tests of the changed modules, no database | Pass: 652 tests, 66 skipped (they need a database) |
| `test:issues-db` on a local PostgreSQL 16 | Pass: 42 tests, one new with 60 Issues across pages |
| `test:coordination-db` on a local PostgreSQL 16 | Pass: 13 tests |
| SDK tests | Pass: 2,039 |
| Typecheck: web app, API, SDK, MCP, CLI | Pass |
| ESLint on changed files | Pass, no errors |
| Production build of the web app | Pass |
| Browser specs, screenshots, request count in a browser | Not run: no browser may be started in this environment |

## Requests on first load

Read from the code, because no browser may be started here.

| Page                      | Before                                               | After                                                                       |
| ------------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------- |
| `/issues`, on the server  | 9 reads; the rows are the last, after the page's own | 8 reads at once; the rows and the agents on them run while the page is sent |
| `/issues`, in the browser | 0                                                    | 3: fields, view counts and the current count                                |

## Deviations

- The layout and the Manage views page are in the `(list)` route group (`issues/(list)/layout.tsx`, `issues/(list)/views/page.tsx`), so an Issue's own page does not load the list's views. The addresses are as in the Brief.
- Fields and counts stay in the shared `/api/list-views` routes from Phase 4. Only the rows have a route of their own, `GET /api/issues`.
- Prefetched rows needed a change to Console's hook, as the Brief allows. A list on another record's page also reads only its own parameters, where Console's hook reads the collection of the open record.
- A link whose long filter waited in another browser's storage shows the view without it, with a message that says so.
- Deleting a project also deletes its list views.

## Known limitations

- The old grid's row numbers and its sums under the table (estimate, sub-issues) are gone.
- A team has no page with a list of Issues. Its Issues are a filter on the Issues list.
- Saved Issue views in the older table stay there after they are copied.
- Next and Previous are not shown when the list's filter was too long for the address.

## Follow-up actions

- Take the screenshots (table, list, board, phone; light and dark) and count the requests on a computer with a browser.
- Walk the journey: open Issues, filter, save as a view, share it, reload, change it, discard it, set it as default, open Issues again.
- Phase 7: move the portfolio off `/api/saved-views`, and make template views for projects and initiatives list views too.
