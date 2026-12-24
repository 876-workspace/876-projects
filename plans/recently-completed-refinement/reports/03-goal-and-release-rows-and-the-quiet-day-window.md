# Goal and release rows and the quiet-day window

## Summary

Completed goals and released releases now show as their own rows, with up to two
reserved places, and a goal row replaces its issue rows and rollup. A day with
fewer than three rows widens to seven days and the count line says so. Newly
arrived rows get one shimmer pass. The two meta line faults seen at 390 px are
fixed. Scoped tests pass, including the goal and release leak tests against real
SQL. The finished card has not been looked at in a browser. Nothing is committed.

## Changes

- Contract: `rows` adds `goal` and `release`, `counts` adds `goals` and
  `releases`, and `windowSeconds` is `86400 | 604800`. Changeset added.
- New `home-dashboard.completed-highlights.repository.ts`. It reuses the feed's
  visibility and closer SQL, so goal faces and counts follow the same rules as
  issue rows.
- `selectRows`, goal and release rows, and absorption are pure functions in
  `home-dashboard.closed-feed.ts`.
- Goals and releases are read once for seven days and cut to 24 hours, so a
  quiet day costs one extra query.
- Card: goal and release marks, title links and context lines; the new count
  line; empty titles that name the window.
- Meta line: time and model never shrink, the label truncates before the faces,
  avatars overlap less with a 1 px ring.
- Shimmer: new `recently-completed-row.css`, one pass, none under reduced motion.
  The only existing shimmer class is an endless text sweep.

## Changed files

- `sdk/src/home-dashboard.ts`, `sdk/src/resources/home-dashboard.test.ts`,
  `.changeset/completed-goal-release-rows.md`
- `apps/api/src/modules/home-dashboard/`: `closed-feed.ts`,
  `closed-feed.repository.ts`, `service.ts`, their tests, the database test, and
  new `completed-highlights.repository.ts` (all prefixed `home-dashboard.`)
- `src/features/home/`: `recently-completed-card.tsx`,
  `recently-completed-row.tsx`, `recently-completed-row.css` (new),
  `recently-completed-card.test.tsx`, `home-dashboard.test.tsx`
- `src/app/(app)/_components/home-data.tsx`

## Verification

| Command | Result |
| --- | --- |
| `pnpm exec vitest run src/modules/home-dashboard` in `apps/api` | 59 passed, 12 skipped (database tests) |
| Same, with `PROJECTS_HOME_FEED_DB_URL` set to an in-memory PGlite server with all 314 migrations | 71 passed |
| `pnpm --dir sdk exec vitest run src/resources/home-dashboard.test.ts` | 4 passed |
| `pnpm vitest run src/features/home` | 38 passed |
| `tsc --noEmit -p .` in `sdk` and `apps/api` | exit 0 |
| `tsc --noEmit -p .` at the root | exit 2: three TS2307 errors, all in `.next/dev/types` for `src/app/dev/recently-completed/page`, which is not in the tree. No source errors |
| ESLint on the changed web and SDK paths and the API module | 0 errors; 2 warnings in `home-dashboard.tsx`, not changed here |
| `git diff --check` | exit 0 |
| Meta line CSS measured in headless Chromium, on a hand-written copy of the classes | label truncates first, faces and model stay whole, the label disappears at 200 px |
| Screenshots of the card at 390 px and desktop, light and dark | not run |

## Deviations

- There is no `releases` module in the API. The releases list is gated by the
  `projects` module and project read access, so release rows use the same.
  "Releases module off" therefore means `projects` off.
- The Brief gives no view rule for releases. They follow the goal rule: Mine is
  the releaser or an issue in the release that is in Mine; a team view needs an
  issue in the release from that team; My projects uses the release's project.
- `ModelName` still puts `truncate` on its inner name span. Its wrappers never
  shrink, so it cannot take effect. The test checks the wrappers, because
  changing `ModelName` is outside the scope.
- The goal row key is `goal-completed:<id>`, not the rollup's `goal:<id>`, so
  finishing a goal counts as a new row.
- With no issues but a goal or release, the line reads "0 issues completed … ·
  1 release".
- Files outside the listed scope: `home-data.tsx` and `home-dashboard.test.tsx`
  needed the two new counts, and the row stylesheet is new.

## Known limitations

- Only a view's own refresh shimmers. Switching views does not. When a refresh
  widens the window, the older rows that appear also shimmer.
- A goal row reads all of that goal's completed issues to name its contributors.
- A goal or release with more than the two reserved places is counted but shows
  only when the work rows leave room.
- The database tests are still skipped unless `PROJECTS_HOME_FEED_DB_URL` is set.
- `service.ts`, `service.test.ts`, `home-data.tsx` and `home-dashboard.test.tsx`
  did not pass Prettier before this change and were not reformatted.
- Feature and module documentation is left to Phase 4.
