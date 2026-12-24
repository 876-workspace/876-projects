# Completed work tabs for each viewer

## Summary

Each viewer now gets their own completed-work tabs: admins Everyone, Mine and their teams; members For you, Mine and their teams. Extra teams, My projects and (for members) Everyone are in an overflow menu. Pins and the default tab are read from and written to `views.personal` under `home.completed`. Mine includes work closed by the viewer or from a Run they started. Nothing is committed.

## Changes

- Contract: `completedScope` accepts `for-you` and `team:<id>`; `recentlyCompleted.scopes` lists the offered views, default first; the query no longer defaults to `everyone`.
- Repository: view filters run on the attributed rows, so counts and rows share one set and visibility is unchanged. `closerProjection` gains `run_created_by_user_id`. `readActiveTeams` reads team names.
- Service: builds the view list and refuses a view it does not offer. A readable team named by a link is added to the overflow.
- Route and Home loader: the route answers 422 "Choose a valid completed-work view."; Home falls back to the default view.
- Card: the tab row, overflow menu and preference handling are in `recently-completed-tabs.tsx`; empty states for Mine and team views.

## Changed files

- `sdk/src/home-dashboard.ts`, `sdk/src/resources/home-dashboard.test.ts`, `.changeset/completed-work-views.md`
- `apps/api/src/modules/home-dashboard/`: `home-dashboard.closed-feed.repository.ts`, `home-dashboard.service.ts` and their tests
- `src/app/api/home/recently-completed/route.ts` and `route.test.ts`
- `src/app/(app)/_components/home-data.tsx` and `home-data.test.tsx`
- `src/features/home/`: `recently-completed-tabs.tsx` (new), `recently-completed-card.tsx`, `recently-completed-card.test.tsx`, `home-dashboard.test.tsx`

## Verification

| Command | Result |
| --- | --- |
| `pnpm vitest run src/features/home src/app/api/home/recently-completed sdk/src/resources/home-dashboard.test.ts 'src/app/(app)/_components/home-data.test.tsx'` | 35 passed |
| `pnpm vitest run src/modules/home-dashboard` (in `apps/api`) | 37 passed |
| `tsc --noEmit` in the root, `sdk` and `apps/api` (API with `--max-old-space-size=8192`; the default heap ran out) | passed |
| `eslint` on the changed web and SDK paths | 0 errors; 2 warnings in `home-dashboard.tsx`, not changed here |
| `eslint` on `apps/api/src/modules/home-dashboard` | no errors; prints a "Pages directory cannot be found" notice |
| One-off run of `readClosedFeed` on in-memory Postgres (PGlite) with all migrations and seeded rows; scratch test removed | every view returned the expected issues; the issue in an unreadable project never appeared |
| Browser check of layout, phone scrolling and the menu | not run |

## Deviations

- Two test files outside the listed scope changed: `home-dashboard.test.tsx` needed `scopes` in its fixture; `home-data.test.tsx` got the test for the forged-link fallback.
- A refused view reuses the error code `projects/invalid-issue-filter`, because `errors.ts` is out of scope. The web route shows the Brief's message; direct API callers see the issue-filter message.
- `for-you` is refused for admins, since it is not offered to them.
- The "See all" footer move in D04 is left to Phase 1, which lists it.

## Known limitations

- `home-dashboard.tsx` keys the card by scope, so a server refresh after a tab change remounts it and reads the preference again; pinned tabs may visibly reorder.
- Unpinning returns a view to its server placement. A view that is a tab by default stays a tab.
- Mine misses agent work from Runs with no `createdByUserId` (D11).
- Team scope is resolved one team at a time, and twice for non-admins. This is cheap with no active teams.
- `home-data.tsx`, the card, the service, its test and `home-dashboard.test.tsx` did not pass Prettier before this change and were not reformatted, to limit merge conflicts.
- Feature and endpoint docs are not published; Brief 04 covers documentation.

## Merge notes

Phase 1 also adds `run_created_by_user_id`. Keep one column and one `projects_runs` join, and keep `viewFilter` on the `attributed` step.
