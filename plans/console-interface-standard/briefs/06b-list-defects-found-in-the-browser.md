# List defects found in the browser

Issue: PROJ-1294 · Report: `plans/console-interface-standard/reports/06b-list-defects-found-in-the-browser.md`

## Objective

The defects in `plans/console-interface-standard/reports/06a-lists-in-the-browser.md` are repaired at their cause, in the shared list code.

## Requirements

Work in this order. The numbers are the report's.

| # | Defect | Required result |
| --- | --- | --- |
| 1 | Every view count answers 400 `views/invalid-filter` | Counts load on every list. One side adds `system:`, not both. Check saved views too |
| 2 | On phones, New and More cover Time tracker | They never overlap at 390 px |
| 3 | The pinned ID header sits on Title | A pinned header cell stays `sticky` when it can also move |
| 4 | Project, assignee and date run together in the list layout | Each value is its own element, with the row's gap |
| 5 | Edit filters adds a filter nobody chose | The panel shows the view's own conditions. An untouched new row is ignored |
| 6 | "No plans yet" when only drafts exist | "No active plans", with a way to all plans. Do this in the shared empty state, for every list with a default view |
| 7 | Tables are wider than their card at 1440 px | Default columns fit, and names take the spare width |
| 8 | "Active projects" wraps on phones | One line, arrow beside the title |
| 9, 10 | Sidebar group labels and the Completed badge lack contrast | At least 4.5 in light and dark |
| 11 | "Rows per page" has no accessible name | It has one |
| 12 | Phone project tabs cut "Runs" and leave an empty band | Tabs fade or end on a whole word, and the band is gone |
| 13 | React "unique key" error from `Shell` and `Sidebar` | No console error |
| 14 | A bad filter link names the wrong view and message | The view in the address, and "This filter is not valid" |
| 15 | Runs shows its count twice | One count |
| 16 | The timeline shows a cycle id | The cycle's name, or "a deleted cycle" |

- [ ] Fix the shared component, not each screen. A second screen with the same fault must be repaired by the same change.
- [ ] Add a regression test for 1, 3, 5, 14 and 16. The others need one only if a realistic mistake would bring them back.

## Constraints

- Keep the design in `plans/console-interface-standard/plan.md`. Change only what the table names.
- Claude Duet works on Phases 9 to 16 in the cloud. Don't start their work.
- Defect 9 is in Console too. Repair Projects only and note it in the report.
- Don't commit, push or start other agents. Leave the changes in the worktree.

## Verification

- The tests beside each changed file, the API tests of `list-views`, and the web type check with `NODE_OPTIONS=--max-old-space-size=8192`.
- Run the app as described under "How the images were made" in the report, and take new images of defects 1 to 8, 12 and 15 at 390 and 1440 px. Save them in `reports/screenshots/lists-repaired/`.
- Run independent checks at the same time. Report each result as seen.

## Deliverables

The uncommitted change, the images and the report, with one row per defect.
