# Calling sessions left idle after each delegate call: report

Issue: PROJ-1081. Branch: `fix/proj-1081-calling-sessions-left-idle-aft`. Pull request: https://github.com/876-workspace/876-projects/pull/506 (into `main`).

## Summary

On current `main`, `eight76 delegate` launches through the recipe path (`commandRecipe`), which never opens a calling session; the calling-session code in `commandDelegateInner` was unreachable because that function now only runs for `--dry-run`. What remained was: callers whose hook could not export an execution id were refused, and refused or failed launches left the recorded worker open. Both are fixed, and the dead calling-session code is removed.

## Changed files

- `cli/src/cli.ts`: `openNativeSessionOf`, `endUnlaunched`, recipe fallback and cleanup; removed the unreachable calling-session branch.
- `cli/src/daemon/run-command.ts`: removed `startCallingSession` and the `started` parent source.
- `cli/src/delegate-calling.test.ts`: new tests.

## Checks

| Command | Result |
| --- | --- |
| `pnpm --filter @876/agent-runtime exec vitest run src/delegate-calling.test.ts src/daemon/delegate-recipe.test.ts` | 14 passed |
| `pnpm --filter @876/agent-runtime exec vitest run` (CI-like env) | 2309 passed, 78 failed; same 78 as `main` |
| `pnpm --filter @876/agent-runtime typecheck` | passed |
| `pnpm check:architecture` | passed |

## Deviations

- The Brief describes calling sessions created per call; that behaviour belonged to the pre-recipe delegate path, which `main` no longer runs. The fix targets the current path instead and deletes the old code.

## Left undone

- `delegate-cli.test.ts` (40 failing tests on `main`) still tests the pre-recipe path.
- No live verification.
