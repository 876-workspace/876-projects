# Report: Phone shell, list rows and usage ring

Phase 13. Brief: `briefs/13-phone-shell.md`.

## Summary

Requirements 1 to 6 are done and were checked in a browser against a local workspace. **Requirement 7 (record pages) is not done**: the record headers and tab bars are being rewritten by Phase 11 in another worktree and are not on this branch. Nothing is committed.

## Changes

- **Top bar.** The usage ring and the running timer are items of the actions capsule. The row above the title, `--console-topbar-float-reserve` and the title offset are gone, so the top reserve is Console's again. The capsule's 40px buttons have a 44px tap area.
- **Timer on a phone.** It takes no room while no timer runs. A running timer shows on every page with a top bar, records included. It opens a sheet. More has a **Time tracker** row for starting one.
- **Create.** The floating button's styles and padding are deleted (no component drew the button any more). On phones, Issue drafts "New issue" and Labels "Add group" moved into the capsule.
- **Rows.** The title takes up to two lines over one muted line, with one trailing value. Status badges are left out on the Failed, Invited and Deactivated views.
- **Return.** Kept lists are cleared on sign-out, on organization change and when the signed-in person changes.
- **Actions.** Revoking a client, deleting an automation rule, removing a layout and cancelling an invitation now ask first, on phone and desktop.
- **Dock and More.** Already Console's since Phase 2. Checked, with no change beyond the Time tracker row.
- **Crash fixed.** Home and project overview failed to open on a phone: their Customize menu row had no icon. The fault came from the Home layout work (Phase 15).

## Decisions made in this phase

| Question | Choice |
| --- | --- |
| How a phone starts a timer once the row is gone | A More row. The capsule holds only a running timer, as the Brief says |
| A row with both an amount and a meta | The amount trails; the meta joins the muted line, so nothing is lost |
| Create buttons in empty states and record sections | Kept. They create a child or answer an empty list; they are not a second page action |

## Lists without the shared phone rows

Every list definition from Phases 6 to 10 has a `phoneRow`. These have their own markup and were not converted: the report viewer table (`features/reports/viewer/report-table.tsx`), Issue drafts, My Work, the Docs hub, Dashboards, the Reports centre, Activity, Glossary and Calendar.

Rows have a mark only where one already existed (projects, users, labels, issues). Marks for the other lists are Phase 11's identity marks.

## Changed files

| Area | Files |
| --- | --- |
| Shell | `components/shell/{shell,phone-shell,account-sheet}.tsx`, `features/time/components/global-timer.tsx` |
| Styles | `design-system/theme/{adaptive,tokens}.css`, `app/globals.css`, `components/ui/876.css`, `features/collaboration/components/post-feed.tsx` |
| Top bar | `design-system/adaptive/shell/phone-top-bar.tsx`, `adaptive/SOURCE.md` |
| Rows | `components/ui/phone-list/phone-record-row.tsx`, `features/lists/{unless-view-says,automation-runs-list,webhook-deliveries-list}.tsx` |
| Confirmations | `features/lists/use-confirm.tsx`, the integrations, automation, users and layouts lists |
| Create and crash | `issues/drafts/page.tsx`, `settings/labels/`, `_components/home-data.tsx`, `project-detail-data.tsx` |
| Tests | `phone-record-row`, `phone-shell`, `global-timer`, `automation-rules-manager` |
| Release note | `.changeset/phone-shell-and-rows.md` |

All under `src/` except the changeset.

## Verification

Browser checks ran in Chromium against a production build, the API with local identity and a throwaway PostgreSQL cluster. All three were removed afterwards.

| Check | Result |
| --- | --- |
| `npx tsc --noEmit -p .` | Pass |
| ESLint on changed files | No errors. 2 warnings on older `window.location.assign` calls |
| Prettier on changed files | Pass. 3 files were unformatted before and are formatted now |
| `next build --webpack` | Pass. Run before the report and changeset were written; no source changed after it |
| Vitest: `components`, `design-system`, `app`, and `features/{lists,time,usage,collaboration,projects,layouts}` | 3,152 of 3,154 passed. Load average was about 50. The `table-demo` and `intake-lists` failures pass alone with a longer time limit (4 and 15 tests) |
| 77 main list, record and settings routes at 360×740 | Pass: no sideways scroll, no bar, dock or row target under 44px, nothing over the title, no leftover strip |
| 390×844 with a 34px bottom and 47px top inset (emulated) | Pass: dock 22px above the edge, capsule below the status bar |
| 360×740 without an inset | Pass: dock keeps its 12px gap |
| Dock after rotating, and after the keyboard closes | Pass. The keyboard was simulated by shrinking `visualViewport` |
| Long press and swipe on a row | Pass |
| Back to a list after opening a record | Pass: 30 rows, scroll 900 → 900 |
| Start a timer from More, see it on a record, stop it | Pass after a minute or more of running (see Known limitations) |
| `adaptive/{shell,lists,pwa}.spec.ts` | Run on a temporary config, port 3928, Chromium for all three projects. Failures other than missing screenshot baselines: see below |
| Screenshots, ten pages, light and dark, 390×844 | `13-screens/` |
| Installed app on a real iPhone or in WebKit | Not run |
| `docs.check` | Not run: refused, the project is outside this session's scope |

Spec failures, neither in a file this phase changed:

- `lists.spec.ts`, "passes the adaptive checks" and the record table test: axe reports `heading-order` in the gallery, on desktop too.
- `shell.spec.ts`, "back, title and actions share one row": the hidden title capsule sits 4px low, which is `--console-topbar-rise`.

Neither was run on the integration branch to confirm it fails there.

## Deviations

- **Requirement 7** is not done (see Summary). After Phase 11 merges, check that each record uses the hero and tab bar, and add `RecordDetail.QuickActions`: no record page on this branch uses it. The Issue page also draws "Archive issue" above its hero.
- **Check first, PROJ-869:** the ring was already inside the capsule. The row that pushed the title down was the desktop float strip, which held the timer on phones.

## Known limitations

- The API refuses to stop a timer in its first minute ("positive duration"), and the sheet shows that message. This is not new.
- A row's separator starts where a 40px avatar would end, so under the Issue list's small type icon it starts partway along the title. Console's row does the same.
- Agents, Fleet, Users and project Finance showed "Projects access unavailable" in the local workspace, and the usage ring had no data, so their content and the ring were not seen in a browser.

## Follow-up actions

Phase 11 (record pages) and Phase 14 (shared controls) are editing files this phase changes. Expect to merge by hand:

- Phase 11: `shell.tsx`, `global-timer.tsx`, `phone-top-bar.tsx`, `adaptive.css`, `tokens.css`, `SOURCE.md`, `home-data.tsx`, `project-detail-data.tsx`. In `phone-top-bar.tsx`, keep this phase's two-value `data-reserve`; drop the `float` line.
- Phase 14: `global-timer.tsx` and its test, `post-feed.tsx`, `SOURCE.md`.
