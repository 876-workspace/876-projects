# Report: Record headers, neighbours, identity marks and not-found pages

Phase 11. Brief: `briefs/11-record-pages.md`.

## Summary

Issues, projects, goals, initiatives, plans, runs, cycles, customers, engagements and teams now draw their header and tabs in the record's layout, as users already did, so they stay in place while the tabs change. Issues, projects, goals and runs step to the previous and next record of the list they were opened from. A missing record and a hidden one show the same page, which names what is missing and leads back.

A first attempt wrote most of the code and ended when its quota ran out, without tests or a report. This attempt reviewed that work, filled the gaps, fixed what the tests found and verified it.

Record pages with real data were not opened in a browser, because no signed-in session is available on this machine.

## Changes

- **Steady header.** Each record has a `layout.tsx` with its header and tab bar. Edit and clone forms, and records nested inside a project, keep their own page. The layout and page share one cached read for each record.
- **Tab bar.** Phones get the icon tab bar and wider screens the labelled tabs. Tabs after the sixth are under More. On a project that now includes Verification, Software, Docs and Glossary. A run's thirteen sections replace the old grouped phone tabs.
- **Run section links** no longer end in `#section`, so choosing a section does not scroll the header away.
- **Neighbours.** A link from a list carries the list's view, filter, sort, search and scope. The API answers previous and next under them. A record the view no longer matches has none and still opens.
- **Not found.** Shared UI `not-found/` with one page for each main record route, and public pages for the root, portal and share routes.
- **Telemetry.** Web vitals and Sentry events raised from a not-found page send the route pattern, not the address.
- **Phone tab bar.** A run's long section labels made the page scroll sideways by 17 px. The frame now clips sideways.
- **Identity marks.** One person avatar, team mark, project mark, customer mark and app mark in lists, headers and pickers. The phone top bar draws a user's avatar beside their name.

## Changed files

| Area                       | Files                                                                                                                                                                                       |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Record layouts and headers | `src/app/(app)/**/layout.tsx`, `*-record-header.tsx`, their pages, `src/features/records/`, `src/lib/records/`                                                                              |
| Not found                  | `src/app/**/not-found.tsx`, `src/lib/not-found/`, `src/components/ui/not-found/`, `analytics/route-scrub.ts`, `src/lib/sentry-scrubber.ts`                                                  |
| Neighbours                 | `apps/api/src/modules/{list-views,issues,projects,delivery,work-structure}/`, `sdk/src/resources/list-views.ts`, `src/app/api/list-views/neighbours/`, `src/features/lists/record-link.tsx` |
| Identity marks             | `src/components/ui/{components,identity,logos}/`, `icons.ts`, `src/design-system/primitives/{record,project}-mark.tsx`, list cells, pickers, event attendees, issue rail, access panels     |
| Top bar and tabs           | `src/design-system/adaptive/{record-detail,shell}/`, `data/route-tabs.tsx`, `SOURCE.md`                                                                                                     |
| Tests                      | Listed under Verification                                                                                                                                                                   |

## Verification

| Check                                                                                                                     | Command                                                      | Result                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Header stays mounted between issue tabs                                                                                   | `npx vitest run src/features/records`                        | Pass: 1                                                                                                                                                                                                                      |
| Neighbours across pages and equal sort values; hidden, missing and filtered-out records; hidden and missing answers match | `record-neighbours.integration.test.ts`, local PostgreSQL 18 | Pass: 11                                                                                                                                                                                                                     |
| List and issue database tests, before the new file                                                                        | Same database, `issues` and `list-views` integration files   | Pass: 120                                                                                                                                                                                                                    |
| API unit suite                                                                                                            | `cd apps/api && npx vitest run`                              | Pass: 6,868; 738 skipped (database)                                                                                                                                                                                          |
| SDK suite                                                                                                                 | `cd sdk && npx vitest run`                                   | 2,037 pass, 1 timed out under load and passes alone                                                                                                                                                                          |
| Web suite                                                                                                                 | `pnpm test`                                                  | 4,659 pass, 23 fail at a load average near 50. Run alone, 12 still fail: 11 also fail on `HEAD` (table demo, docs bulk actions, custom module list, rich document field, runtime timeline) and one exhibit test passes alone |
| Typecheck: web, API, SDK, MCP, CLI                                                                                        | `npx tsc --noEmit`                                           | Pass                                                                                                                                                                                                                         |
| Production build                                                                                                          | `npx next build --webpack`                                   | Pass                                                                                                                                                                                                                         |
| ESLint on changed files                                                                                                   | `npx eslint`                                                 | No new findings. 20 findings in touched files are also on `HEAD`                                                                                                                                                             |
| Prettier on changed files                                                                                                 | `npx prettier --check`                                       | Pass                                                                                                                                                                                                                         |
| `records.spec.ts`, Chromium desktop and Android                                                                           | `npx playwright test adaptive/records`                       | 9 pass, 5 fail, the same 9 and 5 as on `HEAD`                                                                                                                                                                                |
| `records.spec.ts`, signed-in cases (new)                                                                                  | Same                                                         | Not run: `PROJECTS_E2E_STORAGE_STATE` is not set                                                                                                                                                                             |
| `records.spec.ts`, iPhone                                                                                                 | WebKit                                                       | Not run: WebKit is not installed                                                                                                                                                                                             |
| Docs check                                                                                                                | `docs.check`                                                 | Permissions and feature pages are open; Phase 17 writes them after the merge                                                                                                                                                 |

The five browser failures are a gallery form fixture with no level-one heading, and Next's route announcer being a second `alert`.

## Screenshots

`11-screens/`, at 1440×900 and 390×844, light and dark:

- `not-found-unknown-address-*` and `not-found-portal-*` are the real signed-out routes.
- `not-found-all-states-*` draws the not-found component for every kind of record.
- `record-{issue,project,goal,run}-fixture-*` draw the real header, stepper and tab components with invented data. They are not the signed-in pages.

The signed-in record and not-found pages could not be opened.

## Deviations

- `identity/` is copied as the Brief says, with the logos and device types it imports. Nothing in Projects draws a browser, system, maker or sign-in method yet, so it has no user.
- `use-record-neighbours.ts` is copied, but it serves deletion, which these pages do not have. `record-stepper.tsx` reads neighbours itself.
- The top bar draws a mark for users only. Console's `EntityLabel` would draw teams, projects and customers differently from their Projects marks.
- The team initial in Home's recently completed card keeps the team's colour and was not changed to the team mark.
- `ProjectMark` moved to `src/design-system/primitives/`, so design-system pickers may use it.

## Known limitations

- Initiatives, plans, cycles, customers, engagements, teams and users have a way back but no previous and next.
- An address that matches no route shows the public not-found page, without a way back, even to a signed-in person.
- The development server cut off the root layout script during screenshot runs. The production build compiles it.

## Follow-up actions

- Open an issue, project, goal and run while signed in, change tabs, step through a list and run the signed-in cases.
- Decide whether `identity/` should stay before it has a user.
- 876 Projects refused the execution report and session end with "The delegation credential is no longer valid". The orchestrator needs to record this report and close session `agex_01a2ad5c95fd73139930d8ea11fa15b3`.
