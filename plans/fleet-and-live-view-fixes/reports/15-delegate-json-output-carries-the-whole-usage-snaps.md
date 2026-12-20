# delegate --json output carries the whole usage snapshot: report

Issue: PROJ-1098. Branch: `fix/proj-1098-delegate-json-output-carries-t`. Pull request: https://github.com/876-workspace/876-projects/pull/518 (into `main`).

## Summary

`eight76 delegate` now prints a compact launch result (`delegateLaunchResult`) with usage readings and checks only on `--usage`; a failed quota check is one warning. `delegate` and `recipe` output go through `withOneJsonDocument`, so stdout always holds exactly one JSON document. The older dry-run path prints the full quota only with `--usage`.

## Changed files

- `cli/src/cli.ts` (`--usage` flag, `delegateLaunchResult`, `withOneJsonDocument`, `lowQuotaWarning`, quota trimming in `failDelegate` and the legacy outputs)
- `cli/src/daemon/delegate-recipe.test.ts`

## Checks

| Command | Result |
| --- | --- |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/delegate-recipe.test.ts src/cli.test.ts` | 29 passed |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/delegate-cli.test.ts src/daemon/offline-launch.test.ts src/integration/hook-lineage.test.ts` | 46 failed, all failing on `main` too |
| `pnpm --filter @876/agent-runtime typecheck` | passed |
| `pnpm check:architecture` | passed |

## Deviations

- Kept the field name `state` instead of `status`, to match the recipe and the MCP delegate result.

## Left undone

- Removing the unreachable launch code in `commandDelegateInner` and the stale `delegate-cli.test.ts` cases.
