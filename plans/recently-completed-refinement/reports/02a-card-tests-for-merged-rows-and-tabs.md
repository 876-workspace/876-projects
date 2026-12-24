# Card tests for merged rows and tabs

## Summary

The card test file is resolved and covers the Phase 1 rows and the Phase 2 tabs
on the merged code. Every scoped test passes. No source bug was found, and no
non-test source was changed.

- All Phase 1 row tests are kept. Their fixtures now carry `scopes`: Everyone and
  Mine as tabs, My projects in the overflow menu.
- The retry test opens My projects through "More completed views".
- The `Recently completed views` block from Phase 2 is kept, with `counts.issues`.
  Its fixtures have no rows, so only the counts needed converting.
- An empty Mine view expects "Nothing of yours in the last 24 hours". Other views
  expect "Nothing completed yet".

Two tests outside the card file failed on the merged code and were updated:

- The closed feed query test expected the Run join alias `closing_run`. The
  merged query calls it `run` and selects the same column.
- The SDK row shape test had a fixture without `scopes`. Its old-row rejection
  check would also have passed for that reason alone.

## Changed files

- `src/features/home/recently-completed-card.test.tsx`
- `apps/api/src/modules/home-dashboard/home-dashboard.closed-feed.repository.test.ts`
- `sdk/src/resources/home-dashboard.test.ts`

## Verification

| Command | Result |
| --- | --- |
| `pnpm exec vitest run src/features/home src/app/api/home "src/app/(app)/_components"` | 4 files, 40 tests passed |
| `pnpm exec vitest run src/modules/home-dashboard` in `apps/api` | 43 passed, 3 skipped (1 file skipped) |
| `pnpm exec vitest run src/resources/home-dashboard.test.ts` in `sdk` | 3 tests passed |
| `pnpm exec tsc --noEmit -p .` at the root | Exit 0 in 164 s. It ran before the two edits to the API and SDK tests, which change string values only |
| `pnpm exec eslint` on the three changed files | Exit 0 |
| `git diff --check` and `git diff --cached --check` | Exit 0 |
| `git grep` for conflict markers in `src`, `apps`, `sdk`, `mcp`, `cli`, `plans`, `.changeset` | No matches |

Not run: the separate `apps/api` and `sdk` typechecks, and a browser check.

## Left for the orchestrator

- Nothing is staged or committed. Git still lists the conflicted files as
  unmerged until they are added.
- `recently-completed-row.tsx` and the plan `manifest.json` had unstaged changes
  that this Brief did not make.

## 876 problems

- `docs.check` was refused: first for a missing project, then with `PROJ` as
  outside the authorized scope. Only tests and this report changed here.
