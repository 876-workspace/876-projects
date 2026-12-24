# Report: Work-first rows grouped by goal or project

## Summary

The Recently completed card now leads with the completed work. Rows group by goal, else project, else issue; one or two stay as issue rows and three or more become a rollup. Harness is no longer part of the key or the row, so one project and model under two harnesses gives one row. Tests, typecheck and lint pass. The layout has not been seen in a browser.

## Changes

- Contract: `rows` is a union of `issue` and `rollup` with `key`, project identity and `attribution`; `counts.total` is now `counts.issues`. Changeset added (`@876/projects` minor).
- SQL: selects goal, team and assignee; returns goal, team, raw project identity and the closing Run's creator.
- Run-finalize closes with no matched execution use the newest agent issue event whose actor is an execution.
- People (closers, then Run creators) are collected across the whole feed and each is looked up once. The platform client has no batch user read.
- Card: new `recently-completed-row.tsx`, project mark in place of the tick, three-line layout, "View completed activity" footer link, "completed" copy.
- Removed the unused `resolveHarness` and the harness catalog read.

## Changed files

- `apps/api/src/modules/home-dashboard/`: `closed-feed.ts`, `closed-feed.repository.ts`, `closed-feed-actors.ts`, `service.ts`, their tests, new `closed-feed.repository.integration.test.ts` (all prefixed `home-dashboard.`)
- `sdk/src/home-dashboard.ts`, `sdk/src/resources/home-dashboard.test.ts`
- `src/features/home/recently-completed-card.tsx`, `recently-completed-row.tsx`, `recently-completed-card.test.tsx`, `home-dashboard.test.tsx`
- `src/app/(app)/_components/home-data.tsx`
- `.changeset/home-completed-work-rows.md`

## Verification

| Command | Result |
| --- | --- |
| `pnpm --dir apps/api exec vitest run src/modules/home-dashboard` | 28 passed, 3 skipped (database tests) |
| Same, with `PROJECTS_HOME_FEED_DB_URL` set to a migrated throwaway Postgres 18 | 31 passed |
| `pnpm --dir sdk exec vitest run src/resources/home-dashboard.test.ts` | 3 passed |
| `pnpm vitest run src/features/home 'src/app/(app)/_components/home-data' src/app/api/home` | 32 passed |
| `tsc --noEmit -p` for `sdk`, `apps/api` and the root app | Passed (`apps/api` and root with an 8 GB heap) |
| ESLint on the changed files and the API module | Passed |
| Screenshots at 390 px and desktop, light and dark | Not run |

The Brief's `pnpm vitest run apps/api/src/modules/home-dashboard` finds no tests from the root, because the root config excludes `apps/api`.

## Deviations

- Goal rollup line 2 reads `{count} issues completed · Including "{title}"`, without "+ {n} more". The behaviour table asks for the count in context and requirement 6 for the preview with "+ more"; both numbers on one truncated line left little room for the title.
- "View all" on a goal rollup uses the Issues `f` filter on the goal ID, because there is no `goal` search param.
- The goal join also requires the goal's project to match the issue's project, so a goal from another project is never named.
- The team mark tints the team colour instead of filling it, so the initial stays readable in light and dark.
- The right side of the meta line has a 56 px minimum, so the faces never overlap the model.
- The count line says "1 issue" for one.
- The database test is skipped unless `PROJECTS_HOME_FEED_DB_URL` is set, so CI does not run the D09 fallback or hidden-project checks.

## Known limitations

- `harnessKey` is still read by the SQL and no longer used by the service.
- `service.ts`, `service.test.ts`, `home-data.tsx` and `home-dashboard.test.tsx` were not Prettier-clean before this change and were not reformatted.
- Feature and module documentation is left to Phase 4.
- Phase 2 edits the same repository, service, SDK and card files, so merging it onto this work will need the `counts.issues` and row shape changes carried over.
