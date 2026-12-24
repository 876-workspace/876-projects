# Goal rows absorb their issues only when shown

## Summary

`composeCompletedRows` now removes a goal's closes only when the card shows that
goal's row. It selects the rows, absorbs the goals among them, and repeats until
no further goal row appears. A goal without a place keeps its issue rows or
rollup as ordinary work. `selectRows` is unchanged and still exported. Scoped
tests and the API typecheck pass. Nothing is committed.

## Changed files

- `apps/api/src/modules/home-dashboard/home-dashboard.closed-feed.ts`:
  `composeCompletedRows`
- `apps/api/src/modules/home-dashboard/home-dashboard.closed-feed.test.ts`: three
  cases. A third goal with no place shows as a rollup; three goals beside one
  other row all show; four goals show when each absorption frees the next place

## Verification

Commands ran in `apps/api`.

| Command | Result |
| --- | --- |
| `pnpm exec vitest run src/modules/home-dashboard` | 4 files passed, 1 skipped; 62 tests passed, 12 skipped |
| Closed-feed tests against the previous implementation | 1 failed (the third goal case), 20 passed |
| `pnpm exec prettier --check` on the two source files | passed |
| `pnpm exec eslint` on the two source files | exit 0 |
| `pnpm typecheck` | exit 134: Node ran out of heap |
| `NODE_OPTIONS=--max-old-space-size=8192 pnpm exec tsc --noEmit -p .` | exit 0 |
| `git diff --check` | exit 0 |

## Known limitations

- A goal without a reserved place competes by recency like any other work. If its
  issues are older than the rows that fill the card, neither the goal nor its
  issues appear. The five-row limit causes this, not absorption.
- A third goal whose one or two issue rows leave no spare place stays as those
  issue rows, although absorbing them might have made room for its goal row.
