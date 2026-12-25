# Issue lists on 876 Views

Issue: PROJ-753 · Plan: Console interface standard in Projects, Phase 6 · Report: `reports/06-issue-lists.md`

## Objective

The workspace Issues list and the lists of issues inside a project, team, cycle, goal and label use the shared views and table. This phase sets the pattern for Phases 7 to 10. Follow every Decision.

## Check first

- `src/app/(app)/issues/(list)/page.tsx` builds its own view sections and passes `statusView.value`, which defaults to `active`, for every view (the defect in D05).
- Find each user of `IssuesTable`, `IssuesGrid`, `IssueFilterBar` and `IssuesData`. The report lists them all.

## Requirements

### 1. The page pattern

```
src/app/(app)/issues/(list)/layout.tsx   loads access, loadResourceViews('projects.issues') and page actions
src/features/projects/issues/issues-section.tsx     ResourceViewProvider + ResourceList.Root / Header / Controls / Footer
src/features/projects/issues/issues-list-data.tsx   useProjectsViewList -> table, list or board body
src/features/projects/issues/issue-columns.tsx      one column definition per field ID
src/features/projects/issues/issue-phone-row.ts     PhoneRowDefinition
src/app/(app)/issues/views/page.tsx                 ResourceManageViews
src/app/api/issues/route.ts, counts, view-fields    readViewListParams -> projects.issues.list
```

Follow Console `app/(app)/users/_components/users-section.tsx` and `users-list-data.tsx`. The states are: loading (skeleton with the view's columns), empty, no results with Clear filters, error with Retry, no access, offline, and a view that needs repair.

The first page of rows is read on the server and passed to the list, so the first paint does not wait for a second request. If Console's hook cannot take initial rows, add that to `use-projects-view-list.ts`.

### 2. What must still work

- Selection, keyboard movement, the row menu, bulk edits and optimistic updates (`issue-selection.tsx`, `issue-optimistic.ts`, `issue-actions-menu.tsx`)
- Grouping with empty groups shown, using server counts
- Table, list and board layouts. `/board` uses the same resource view and filters
- Showing or hiding sub-issues, now as a `parent` condition the API runs
- Opening an issue and stepping to the next one in the same view
- Live agent markers on rows

### 3. Scoped lists

The project's Issues tab uses the same section with a `projectId` scope. It lists workspace views and that project's own views; a new view asks which of the two it is. Cycle, goal, label and team lists use the scope without a view heading if they are a section of another record.

### 4. Links

Update every link that carries `status`, `f`, `view=all`, `view=mine` or other old parameters, including Home, insights, reports, the command menu and notifications. `git grep -nE "issues\?(status|view|f|assignee|goal)" src` returns nothing old.

### 5. Delete

`issue-filter-bar.tsx`, `issue-filter-builder.tsx`, `issue-display-menu.tsx`, `issues-grid*.ts*`, `issues-grid-controls.tsx`, `issues-table.tsx`, `issue-status-views.ts`, the `saved-views/` folder, `src/app/api/saved-views/` when no report or dashboard uses it, and `sdk/src/issue-filters.ts`. Before you delete a file, move any behaviour that is listed in section 2.

## Out of scope

The issue page itself, My Work, other records.

## Verification

- One test for each standard view in D05: the heading and the exact conditions sent
- A test that a condition cannot leave the project on a project's list
- Browser journey: open Issues, filter, save as a view, share it, reload, change it, discard it, set it as default, open Issues again
- A list of 60 issues across three pages under a priority sort shows each once
- Screenshots of table, list, board and phone, light and dark
- Requests on first load, before and after, from the network panel
