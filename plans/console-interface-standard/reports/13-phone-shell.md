# Report: Phone shell, list rows and usage ring

Phase 13. Brief: `briefs/13-phone-shell.md`.

## Summary

Requirements 1 to 7 are built. A second attempt merged `chore/projects-release-merge`, moved requirements 1 to 6 onto its shell frame and added the record quick actions. Type check, lint, touched tests and a production build pass. **Nothing from the second attempt was opened in a browser.** The merge is staged and not committed (`MERGE_HEAD` is `4423c4881`).

## Changes

- **Top bar.** The usage ring and the running timer are items of the actions capsule. The phone float strip, the floating root-list reserve and `--console-topbar-float-reserve` are gone, so the top reserve is Console's again. The frame skeleton reserves the same row. The capsule's 40px buttons have a 44px tap area.
- **Timer on a phone.** It takes no room while no timer runs. A running timer shows on every page with a top bar, records included. It opens a sheet. More has a **Time tracker** row for starting one.
- **Create.** The floating button's styles and padding are deleted (no component drew the button any more). On phones, Issue drafts "New issue" and Labels "Add group" moved into the capsule.
- **Rows.** The title takes up to two lines over one muted line, with one trailing value. Status badges are left out on the Failed, Invited and Deactivated views.
- **Return.** Kept lists are cleared on sign-out, on organization change and when the signed-in person changes. Sign-out also forgets the page background.
- **Actions.** Revoking a client, deleting an automation rule, removing a layout and cancelling an invitation now ask first, on phone and desktop.
- **Dock and More.** Already Console's since Phase 2. Checked, with no change beyond the Time tracker row.
- **Record pages.** The hero and tab bar came with Phase 11. Phones now get quick actions (table below). The Issue page starts with its hero: on phones "Archive issue" follows the inline controls, and desktop is unchanged.

| Record   | Quick actions                    | Shown to                           |
| -------- | -------------------------------- | ---------------------------------- |
| Issue    | Comment (opens Discussion)       | `comments.create`                  |
| Issue    | Assign (opens the Details sheet) | `issues.edit`                      |
| Project  | Issues                           | `issues` module and `issues.view`  |
| Project  | Docs                             | anyone who can open the project    |
| Goal     | Comment (goes to the comments)   | `projects.edit`                    |
| User     | Email                            | a user with an email address       |
| Customer | Email, Call                      | a primary contact with that detail |

## Decisions made in this phase

| Question                                           | Choice                                                                                                                                                                               |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| How a phone starts a timer once the row is gone    | A More row. The capsule holds only a running timer, as the Brief says                                                                                                                |
| A row with both an amount and a meta               | The amount trails; the meta joins the muted line, so nothing is lost                                                                                                                 |
| Create buttons in empty states and record sections | Kept. They create a child or answer an empty list; they are not a second page action                                                                                                 |
| Which records get quick actions                    | Those with a common, non-destructive command that already exists. Initiative, plan, run, cycle, engagement, team and the smaller detail pages have none beyond the top bar's actions |
| Creating from quick actions                        | Left out, so the capsule's plus stays the one way to create                                                                                                                          |
| The release's truncating timer button              | Dropped. It fitted the label beside the phone capsule; the phone now has an icon in the capsule                                                                                      |

## Lists without the shared phone rows

Every list definition from Phases 6 to 10 has a `phoneRow`. These have their own markup and were not converted: the report viewer table (`features/reports/viewer/report-table.tsx`), Issue drafts, My Work, the Docs hub, Dashboards, the Reports centre, Activity, Glossary and Calendar.

Rows have a mark only where one already existed (projects, users, labels, issues). Marks for the other lists are Phase 11's identity marks.

## Changed files

| Area          | Files                                                                                                                                      |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Shell         | `components/shell/{shell,shell-frame,frame-skeleton,phone-shell,account-sheet}.tsx`, `features/time/components/global-timer.tsx`           |
| Styles        | `design-system/theme/{adaptive,tokens}.css`, `app/globals.css`, `components/ui/876.css`, `features/collaboration/components/post-feed.tsx` |
| Top bar       | `design-system/adaptive/shell/phone-top-bar.tsx`, `adaptive/SOURCE.md`                                                                     |
| Rows          | `components/ui/phone-list/phone-record-row.tsx`, `features/lists/{unless-view-says,automation-runs-list,webhook-deliveries-list}.tsx`      |
| Confirmations | `features/lists/use-confirm.tsx`, the integrations, automation, users and layouts lists                                                    |
| Create        | `issues/drafts/page.tsx`, `settings/labels/`                                                                                               |
| Record pages  | the issue, project, goal, user and customer record headers, their action files, `issue-sheet-root.tsx`, the project `layout.tsx`           |
| Tests         | `phone-record-row`, `phone-shell`, `global-timer`, `automation-rules-manager`                                                              |
| Release notes | `.changeset/phone-shell-and-rows.md`, `.changeset/phone-record-quick-actions.md`                                                           |

All under `src/` except the changesets.

## Verification

Second attempt, on the merged tree:

| Check                                                                                                                                  | Result                                                                                                               |
| -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `npx tsc --noEmit -p .`                                                                                                                | Pass                                                                                                                 |
| ESLint on resolved and edited files                                                                                                    | No errors. 2 warnings on older `window.location.assign` calls                                                        |
| Prettier on edited files                                                                                                               | Pass                                                                                                                 |
| Vitest: shell, time, adaptive, usage, phone list, records, customers, project overview, the issue, goal, project, user and Home routes | 113 files, 558 tests pass                                                                                            |
| Vitest: `shell-frame`, automation settings, `features/lists`                                                                           | 6 files, 99 tests pass                                                                                               |
| Temporary test: Assign opens the Details sheet                                                                                         | Pass, then deleted                                                                                                   |
| `next build --webpack`                                                                                                                 | Pass                                                                                                                 |
| Browser, Playwright and screenshots                                                                                                    | Not run                                                                                                              |
| `docs.check`                                                                                                                           | Ran. Open: the feature page (behaviour tier) and informational module and component pages. Phase 17 writes the pages |

First attempt, before the merge. These cover requirements 1 to 6 on the old shell, so they say nothing about the frame components. Its browser used a production build, local identity and a throwaway PostgreSQL cluster.

| Check                                                    | Result                                                                                                                                                                                                                                                         |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 77 main list, record and settings routes at 360×740      | Pass: no sideways scroll, no bar, dock or row target under 44px, nothing over the title, no leftover strip                                                                                                                                                     |
| 390×844 with a 34px bottom and 47px top inset (emulated) | Pass: dock 22px above the edge, capsule below the status bar                                                                                                                                                                                                   |
| 360×740 without an inset                                 | Pass: dock keeps its 12px gap                                                                                                                                                                                                                                  |
| Dock after rotating, and after the keyboard closes       | Pass. The keyboard was simulated by shrinking `visualViewport`                                                                                                                                                                                                 |
| Long press and swipe on a row                            | Pass                                                                                                                                                                                                                                                           |
| Back to a list after opening a record                    | Pass: 30 rows, scroll 900 → 900                                                                                                                                                                                                                                |
| Start a timer from More, see it on a record, stop it     | Pass after a minute or more of running (see Known limitations)                                                                                                                                                                                                 |
| `adaptive/{shell,lists,pwa}.spec.ts`                     | Run on a temporary config, Chromium for all three projects. Failures other than missing screenshot baselines: `heading-order` in the gallery (`lists.spec.ts`), and the hidden title capsule 4px low (`shell.spec.ts`). Neither file was changed by this phase |
| Screenshots, ten pages, light and dark, 390×844          | `13-screens/`, taken before the merge                                                                                                                                                                                                                          |
| Installed app on a real iPhone or in WebKit              | Not run                                                                                                                                                                                                                                                        |

## Deviations

- **Check first, PROJ-869:** the ring was already inside the capsule. The row that pushed the title down was the desktop float strip, which held the timer on phones.

## Known limitations

- The API refuses to stop a timer in its first minute ("positive duration"), and the sheet shows that message. This is not new.
- A row's separator starts where a 40px avatar would end, so under the Issue list's small type icon it starts partway along the title. Console's row does the same.
- Agents, Fleet, Users and project Finance showed "Projects access unavailable" in the local workspace, and the usage ring had no data, so their content and the ring were not seen in a browser.

## Follow-up actions

- Commit the staged merge.
- Signed in at 390×844: open a root list, a record of each kind in the quick actions table and a running timer. Check the title under the capsule, the quick action row and Assign.
- Phase 14 edits `global-timer.tsx` and its test, `post-feed.tsx` and `SOURCE.md`. Expect to merge by hand.
