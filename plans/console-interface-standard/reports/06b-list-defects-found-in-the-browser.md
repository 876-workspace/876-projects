# Report: list defects found in the browser

Branch `feature/console-interface-standard-06b-list-defects`, uncommitted. The 16 defects of `06a-lists-in-the-browser.md` are repaired. Images are in `screenshots/lists-repaired/`.

A first attempt ended without a report. This one kept its changes, reviewed them, added ellipses to cut names, and ran the checks below.

## Defects

| # | Repair | Seen in the browser |
| --- | --- | --- |
| 1 | The API takes view references (`system:<id>` or `saved:<id>`) and adds no prefix of its own (`apps/api/src/platform/views/list-counts.ts`) | All 17 lists answered 200. A saved view counted its 2 records |
| 2 | On phones the timer sits in the top bar's row, between Back and the actions (`theme/adaptive.css`, `shell.tsx`) | No overlap at 390 px on 19 screens |
| 3 | A pinned header cell no longer also gets `relative` (`data-table.tsx`). The column menu floats over the header edge | ID and Title headers read in full |
| 4 | Project, assignee and date are each their own element | Separated in the list layout |
| 5 | A new row does not run until changed. The panel opens on an empty row and lists the standard view's conditions | Panel at 390 and 1440 px |
| 6 | The shared empty state says "No active …" and offers all records. Verification says "No verification waiting" | "No active plans" with "All plans" |
| 7 | Narrower default columns; the name column takes the spare width and ends in an ellipsis | Table width equalled its card (1102 px) on every table that had rows |
| 8 | The view heading stays on one line | "Active projects" on one line |
| 9 | Sidebar group labels use the muted colour | axe: no violations, light and dark |
| 10 | Light `green-fg` is `#147a3a` | axe: no violations on Runs, light and dark |
| 11 | Both pagers name the select "Rows per page" | axe: no violations |
| 12 | Cut tabs fade. The timer's band is gone | Decisions at 390 px |
| 13 | The two server-made elements passed to `Sidebar` have keys | No console error on Goals and Issues in `next dev` |
| 14 | An unreadable link keeps the view it names and says "This filter is not valid" | "All issues" with that message |
| 15 | The table footer says "Totals on this page"; only the pager counts | One count on Runs |
| 16 | The activity API adds the cycle's name; a deleted one reads "a deleted cycle" | "changed cycle to Sprint 4" |

## Changes to check before merging

- **Runs hides Tokens and Owner by default.** The default columns did not fit otherwise. Both can be turned on.
- **Names are narrower on some lists.** At 1440 px the Issues title column is about 226 px (it was 320 px, in a table that scrolled), and long titles are cut.
- **The counts API changed.** `views` took bare ids and now takes references. The only caller in this repository is the web app, which already sent references. A changeset records it.
- Other default column widths are smaller on ten lists (`sdk/src/views/resources/`).

## Verification

| Check | Result |
| --- | --- |
| Web tests for the changed areas | 96 files, 595 passed. After the last edits, 64 files, 572 passed |
| API tests: `list-views`, `platform/views`, `issues.test.ts` | 171 passed, 59 database tests skipped. After the last edit, `platform/views` 30 passed |
| Database tests: `list-views` and `issue-views`, throwaway PostgreSQL 18 | 72 passed |
| Web type check, 8192 MB | Passed |
| API type check, 8192 MB | Passed. It ran out of memory at 4096 MB |
| `next build --webpack` | Passed |
| ESLint on changed TypeScript files | Passed |
| `git diff --check` | Passed |
| Prettier on changed files | Three files flagged, all already unformatted before this change: `list-states.tsx`, `issue-timeline.ts` and `issue-timeline.test.ts`. Left as they were |

The first test runs timed out on a heavily loaded machine (load above 20). They passed with 60-second timeouts and four workers.

The images and measurements come from a production build with local identity and sample data.

## Deviations

- Defect 9 is also in Console. Only Projects is repaired.
- Added `.changeset/list-defects-in-the-browser.md`, as earlier phases did.
- Images were also taken for defects 9 and 14.

## Known limitations

- Initiatives, Teams, Task lists, Releases, Reviews and Verification had no rows in the default view, so their table widths are checked only by adding up the column widths.
- The view menu shows counts for standard views, not saved views, as before.
- Not checked: Safari, a real phone, other widths, keyboard use and screen readers.
- `docs.check` did not finish: the 876 tool timed out.

## Follow-up actions

- Phases 12 to 14 (cloud) change the Issue timeline, the phone shell and shared controls. Expect to merge `issue-timeline.ts`, `shell.tsx` and `adaptive.css` with care.
