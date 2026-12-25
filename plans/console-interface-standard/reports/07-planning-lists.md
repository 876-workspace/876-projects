# Report: Project, goal, initiative and cycle lists

Phase 7. Brief: `briefs/07-planning-lists.md`.

## Summary

Projects, Goals, Initiatives, Cycles, Labels, Teams, Task lists and Project updates run on the same views, table and phone rows as Issues. Each list's view, filter, sort, search and paging run in the API, so a page is always full. The old filter bars, filter parsers, saved-view code and the portfolio are gone.

## Changes

- One set of list parts (`src/features/lists`) draws all eight. A list is a small file: its columns, phone row, groups and words. The page, states, pager, heading and Manage views page are shared.
- One API part (`resourceListHandlers`) answers the rows, counts and fields of a list on views. A list says which rows exist for the caller, its fields and how to read a page. No filter can widen what the caller may read or leave the list's project or team.
- **Projects** has a table, cards and a timeline. Teams, progress, runs, checks, documentation, blocked work and the last update come with the rows in a fixed number of queries. `GET /projects/portfolio` and `projects.projects.portfolio()` are deleted.
- **Goals** no longer folds columns by content. It has a progress column.
- **Initiatives** filters in the API. The old page dropped rows after paging (D06). Rollups load for the page's rows in one call.
- **Cycles** has views, sort, paging and counts. A team's page is the same list inside that team, and says when cycles are turned off for it.
- **Labels** has search and sorting only. People who may edit labels still change a label's group in its row.
- **Teams** shows members, access and the parent team. The form for a new team stays above the list.
- **Task lists** has a page on the project's Work tab, `/projects/[projectId]/issues/task-lists`. A row opens the Issues of that list. Edit, Archive, Restore, Move up and Move down are in the row's menu.
- **Project updates** has All, Following, Published and Drafts. Drafts exist only for people who may edit projects. The weekly digest and the Follow button stay.
- People, teams and projects show by name and mark. A private team or project that the reader may not open says only "Private team" or "Private project".
- Issues can be filtered by task list, which the Task lists page uses.
- Template views for projects and initiatives become list views, like those for Issues.

## Standard views, corrected against the SDK

| List            | Views, default first                                                                                    | Difference from the Brief                                                                      |
| --------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Projects        | Active (planned or active), Planned, Paused, Completed, Canceled, All, Archived (footer)                | Statuses are planned, active, paused, completed and canceled. Archived is a date, not a status |
| Goals           | Active (open), Completed, Canceled, All                                                                 | None                                                                                           |
| Initiatives     | Active, At risk, Off track, Owned by me, Proposed, Planned, Completed, Canceled, All, Archived (footer) | The old page also had At risk, Off track, Owned by me and Proposed; they stay                  |
| Cycles          | Active, Upcoming, Completed, All                                                                        | The status follows from the dates                                                              |
| Labels          | Labels                                                                                                  | None                                                                                           |
| Teams           | Active, All, Retired (footer)                                                                           | A team is retired, not archived                                                                |
| Task lists      | Open, Completed, All, Archived (footer)                                                                 | The status follows from the list's Issues                                                      |
| Project updates | All, Following, Published, Drafts                                                                       | The old page had Following; it stays                                                           |

The Status column is off where a view fixes one status, and on in views that mix them.

## Changed files

| Area       | Files                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lists      | `src/features/lists/**`                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Pages      | `src/app/(app)/{projects,goals,initiatives,cycles,labels,project-updates,settings/teams}/(list)/**`, `teams/[teamId]/cycles/**`, `projects/[projectId]/issues/{(list),task-lists}/**`                                                                                                                                                                                                                                                     |
| Web routes | `GET /api/list-views/rows`, `src/lib/views/{view-api,list-access}.ts`, `src/lib/client/list-views.ts`                                                                                                                                                                                                                                                                                                                                     |
| API        | `modules/list-views/{resource-list,request-teams}.ts` and a `*-view.ts` file in projects, initiatives, work-structure, labels, teams and coordination                                                                                                                                                                                                                                                                                     |
| SDK        | `list-rows.ts`, `list-views.ts`, `resources/list-views.ts`, `views/resources/*.ts`                                                                                                                                                                                                                                                                                                                                                        |
| Deleted    | `features/projects/portfolio/**`, `projects-data`, `project-list`, `goal-filter-bar`, `goal-filters`, `goal-list-data`, `goal-list-table`, `cycle-list*`, `cycle-filters`, `team-cycles-view`, `work-breakdown*`, `status-options`, `initiatives-data`, `initiative-list*`, `initiative-filter-bar`, `initiative-filters`, `save-view-form`, `src/app/api/initiatives/views/`, `src/app/api/saved-views/`, `project-portfolio.service.ts` |

## Verification

| Check                                                     | Command                                                                                                                                          | Result                                                                 |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| Whole web test suite                                      | `npx vitest run`                                                                                                                                 | 4,794 pass, 10 failed; the 10 were corrected and pass in the next line |
| Lists, navigation, Issues and routes after the last edit  | `npx vitest run src/features/lists src/components/shell "src/app/(app)/settings/_lib" src/features/projects/issues src/app/api/list-views`       | Pass: 139                                                              |
| API modules changed here                                  | `npx vitest run src/modules/{projects,initiatives,labels,teams,work-structure,list-views,issues,coordination,templates,automation} src/platform` | Pass: 1,226, 141 skipped                                               |
| API on a local PostgreSQL 16: issues, coordination, views | `npx vitest run --config vitest.{issues,coordination,projects}-db.config.ts`                                                                     | Pass: 124; 1 fails on the base branch too                              |
| Project access matrix                                     | `npx vitest run --config vitest.knowledge-db.config.ts src/http`                                                                                 | 3 pass, including every new list; 2 fail on the base branch too        |
| SDK tests                                                 | `cd sdk && npx vitest run`                                                                                                                       | Pass: 2,038                                                            |
| Typecheck: web app, API, SDK, MCP, CLI                    | `tsc --noEmit` in each                                                                                                                           | Pass                                                                   |
| ESLint on changed files                                   | `npx eslint`                                                                                                                                     | Pass                                                                   |
| Production build                                          | `pnpm build:next`                                                                                                                                | Pass                                                                   |
| Browser specs and screenshots                             |                                                                                                                                                  | Not run: no browser in this environment                                |

These fail without this change too:

- `project-foundations.integration.test.ts`: "removes archived and moved Issues and stops crediting reopened work in progress history"
- `project-access-matrix.integration.test.ts`: "accounts for every mounted GET route" (72 routes of other features are not listed) and "enforces the one access function across every project-scoped GET route" (`milestone-promotions/origin` answers 200)
- `vitest.knowledge-db.config.ts`: 11 tests of the one-brief, knowledge data model and account merge suites, none in code changed here

## Deviations

- The Brief names a "project Work tab" for task lists. That tab is the project's Issues page, so Task lists is a page beside it, with a link each way. The work breakdown on the project's overview is gone: the Issues list shows the same work, and a task list opens its own Issues there.
- The list pages are in `(list)` route groups, so a record's own page does not load the list's views.
- Rows of all eight lists come from one web route, `GET /api/list-views/rows`, not one route per list.
- Cards and timeline are for medium and wide screens. A phone has one row design for each list.
- Goals are filtered at `/goals/all/counts` and `/goals/all/view-fields`. The SDK already asked there, but the API answered at `/goals/counts`, so the counts of Phase 3 never worked for goals.

## Known limitations

- The timeline shows the projects of the current page.
- Task lists move one step at a time, and only in the manual order without groups.
- Teams answers "not found" while the workspace's teams feature is off, as before.
- The Labels page in Settings, with archived labels, keeps its own table until Phase 10.

## Follow-up actions

- Take the screenshots of each list on desktop and phone.
- Repair `project-access-matrix.integration.test.ts`: it fails without this change too (see Verification).
