# Report: List view contract, storage and API queries

Phase 3. Brief: `briefs/03-list-views-contract-and-api.md`.

## Summary

The Projects API stores list views and runs them on the server for Issues, Projects, Goals and Initiatives. A request names a view; the API reads it as the caller, adds the caller's own access outside the filter, and answers 400 or 404 when any part does not resolve. No page changed.

## Changes

- The 876 Views contract is in `sdk/src/views`, exported as `@876/projects/views`. The query compiler is in `apps/api/src/platform/views` and never reaches the browser.
- `@876/projects/list-views` holds the record, inputs and conflict error. `projects.listViews` is the SDK resource.
- `projects_list_views` table and migration `20261225000000_list_views`. It only adds the table.
- `/list-views` routes for list, create, read, update, duplicate and delete.
- `view`, `filter`, `sort` and `ending_before` on the four list endpoints, with `/counts` and `/view-fields` beside each.
- The Linear-compatible API builds a view filter instead of the older filter JSON.
- `apps/api/scripts/copy-list-views.ts` copies stored views and preference keys. Dry run by default; it deletes nothing.

## Changed files

| Area | Files |
| --- | --- |
| Contract | `sdk/src/views/**`, `sdk/src/list-views.ts`, `sdk/src/resources/list-views.ts` |
| Query parts | `apps/api/src/platform/views/**` |
| Storage and routes | `apps/api/src/modules/list-views/**`, `prisma/schema/coordination.prisma`, the migration |
| Lists | `modules/issues/issue-view-*.ts`, `modules/projects/project-view.ts`, `modules/work-structure/goal-view.ts`, `modules/initiatives/initiative-view.ts` and their controllers, services and routes |
| Script | `apps/api/scripts/copy-list-views.ts`, `modules/list-views/{copy,convert}-saved-views.ts` |

## Verification

| Check | Result |
| --- | --- |
| `vitest run` in `sdk` | Pass: 251 files, 2,055 tests |
| `vitest run` in `apps/api`, no database | Pass: 668 files; 71 skipped (they need a database) |
| `test:issues-db` on a local PostgreSQL 16 | Pass: 41 tests |
| `test:coordination-db` on a local PostgreSQL 16 | Pass: 13 tests |
| `prisma migrate deploy` on an empty database | Pass |
| Copy script on fixture rows of all four types, run twice | Pass (in `test:issues-db`) |
| `vitest run` in `mcp` | Pass: 126 files, 1,028 tests |
| `vitest run` in `cli` | 41 tests fail in 18 files. The same 41 fail on the integration branch without this change |
| `tsc --noEmit` for the API, MCP, CLI and web app | Pass |
| ESLint on changed files | Pass, 2 older warnings |
| `pnpm check:database`, `check:architecture`, `test:scripts` | Pass |
| Copy script against real stored views | Not run: no live database may be used |

## Deviations

- `status` and `type` are relation fields, not enum. The registry rejects an enum with no options, and both differ per organization.
- An Issue `filter` that starts with `{` is still read as the older filter JSON, because the web pages send it until Phase 6. `sdk/src/issue-filters.ts` and `issueFilterToPrismaWhere` stay until then.
- Goals extend `/goals/all`, the route the page uses. Projects extend `GET /projects`, not the portfolio route.
- Any sort other than updated, created or completed is ordered over all matching rows and then cut into pages. The older priority order sorted only within a page.
- A Project `team` filter matches open teams only. Goal and Initiative `/view-fields` name only the teams the caller may read.
- Stored names may be 120 characters; new ones 80. Live data could not be checked.
- `updatedAt` was added to Initiatives, and a sort-only `position` to Projects and Issues.
- `/view-fields` gives no options for people or customers: the API holds no names for them.

## Known limitations

- The copy script lists, and does not convert, Project and Plan views with search text and views with an Initiative scope. It cuts descriptions at 280 characters and drops "Overdue: false", which narrowed nothing.
- Plan views are copied under `projects.plans` without a check, because that list's definition arrives in Phase 8. It must use the fields `status`, `kind` and `goal`.

## Follow-up actions

Apply the migration before the new API is deployed. Then run the copy script dry, read its list, and run it with `--apply`.

## Corrections after review

- Goal and Initiative `/view-fields` named every team, private ones included. They now name only the teams the caller may read, with a test.
- A revision conflict returned the current view even when its owner had just made it private. It is now 404.
