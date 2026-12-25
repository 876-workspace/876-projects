# Report: Record pages on the current interface branch

Phase 11, merge. Brief: `briefs/11b-record-pages-merge.md`.

## Summary

Record pages now work with the activity timeline, project tiles, settings lists and list repairs merged after they began. The merge is staged and not committed. No signed-in session is available on this machine, so no record page was opened in a browser.

## Conflicts

| File                                                       | How it was settled                                                                                                                  |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `issue-detail-data.tsx`                                    | Phase 11's cached reads and header-free body, with `ActivityHistory`, `RecentActivity` and `ActivityParams`.                        |
| `issue-page-component-composition.tsx`                     | Takes `activity`. `IssueSheetRoot` stays only in the layout: a second one would cut the header's Details button off from its sheet. |
| `issue-route-page.tsx`                                     | Passes `parseActivityParams`; no longer reads the collection.                                                                       |
| `project-detail-data.tsx`, `projects/[projectId]/page.tsx` | Tiles, `roleKeys` and `customizing` kept. Header actions and controls removed, because the layout draws them.                       |
| `project-overview.tsx`, its test                           | `LayoutGrid` imports kept, header imports removed; both sets of navigation mocks.                                                   |
| `member-roster.tsx`                                        | Deleted. The users list and rail already draw Phase 11's `UserAvatar` through `member-avatar.tsx`.                                  |
| `home-dashboard.tsx`                                       | The incoming split into sections, with `ProjectMark` at its Phase 11 path.                                                          |
| `engagement-detail-view.tsx`                               | Phase 11's removal of the in-page header; the incoming tables kept.                                                                 |
| `load-run-detail.ts`                                       | Cached `loadRun`, with the incoming activity filter and page size.                                                                  |
| `icons.ts`, `SOURCE.md`                                    | Both sets of icons and rows.                                                                                                        |

## Changes beyond the conflicts

- **Customize.** Now in `ProjectHeader`, offered on the overview only and not while editing. The incoming action had no icon, which makes the header throw outside production; it has one now. When a layout cannot be loaded the action still shows, and the page says why editing is unavailable.
- **Way back from an issue.** The stepper returns to the project's, goal's, cycle's or label's Issues list, as the page did before Phase 11. `readIssueCollection` and its type are gone.
- **History links.** Activity filters, the person filter and paging keep the `c_` parameters, so Previous, Next and the way back survive them. An issue's "All activity" link keeps them too.
- **One read per record.** The relationships panel, development links and duplicate banner use `loadIssue`. The project overview and its initiative chips share `loadProjectOverview`.
- **Dead files.** `components/access/member-utils.ts`, its test and `member-types.ts` had no user left once the roster went.
- **Tests.** Added `record-stepper.test.tsx` (replaces `issue-collection.test.ts`), `activity-params.test.ts` and a Customize case in `project-overview.test.tsx`. `project-detail-data.test.tsx` passes `roleKeys`.

## Reading each record once

Checked by searching the source for every `issues.retrieve`, `projects.retrieve` and `projects.overview` call and following each component the two pages render. It was not measured at run time: React's request cache does nothing in Vitest, and the pages could not be opened signed in.

- **Issue:** header, title, page and the three panels go through `loadIssue`. Parent, linked and duplicate issues are other records. The key is the address's reference in the header and the identifier in the panels, so an address that uses an issue's ID would read it twice.
- **Project:** header and title share `loadProject`; page and chips share `loadProjectOverview`. The overview answer also contains the project, so the overview tab still makes one of each.

## Verification

| Check                                                             | Command                                                                   | Result                                                                                                               | Observed      |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------- |
| SDK typecheck                                                     | `cd sdk && npx tsc --noEmit`                                              | Pass                                                                                                                 | Observed      |
| API typecheck                                                     | `cd apps/api && NODE_OPTIONS=--max-old-space-size=12288 npx tsc --noEmit` | Pass                                                                                                                 | Observed      |
| Web typecheck, after all edits, `.next/types` deleted             | `npx tsc --noEmit`                                                        | Pass                                                                                                                 | Observed      |
| Web tests: the Brief's folders and `src/features/initiatives`     | `npx vitest run …`                                                        | 1,319 pass, 3 fail under load                                                                                        | Observed      |
| Those 3 files alone (`intake-lists`, `lists`, `runtime-timeline`) | `npx vitest run`                                                          | 93 pass                                                                                                              | Observed      |
| API tests: `list-views`, `issues`, `projects`                     | `npx vitest run`                                                          | 537 pass, 11 hook timeouts, 179 skipped (database)                                                                   | Observed      |
| Those 11 files alone                                              | `npx vitest run`                                                          | 108 pass                                                                                                             | Observed      |
| ESLint on merged and edited files                                 | `npx eslint`                                                              | 2 errors and 2 warnings in `issue-detail.tsx` and `home-dashboard.tsx`, all in lines the incoming branch already has | Observed      |
| Prettier on the same files                                        | `npx prettier --check`                                                    | Pass                                                                                                                 | Observed      |
| Conflict markers and unmerged paths                               | `git grep`, `git diff --diff-filter=U`                                    | None                                                                                                                 | Observed      |
| Database integration tests                                        | None                                                                      | Skipped; port 5432 was not touched                                                                                   | Not run       |
| Browser and Playwright                                            | None                                                                      | No signed-in session                                                                                                 | Not run       |
| Docs check                                                        | `docs.check`                                                              | Refused: the project is outside this session's scope                                                                 | Could not run |

## What is left

- **Home throws in development.** `home.customize` in `app/(app)/_components/home-data.tsx` is an overflow action with no icon, so `placeActions` throws outside production. It is Phase 15's and outside this merge. Giving it an icon created at module scope fixes it.
- Links inside a record other than tabs and history links still drop the list context: a project's "All activity" and "All updates", and Customize.
- Unused on the incoming branch already, and left: `features/projects/mobile-list.tsx`, `RUN_STATUS_LABELS`, `toUiWebhookDelivery` and `updateDashboardWidgetInputSchema`.
- Open an issue and a project while signed in, step through a list, filter the history and open Customize.
