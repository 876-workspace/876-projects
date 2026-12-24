# Token Pass window, account name and install settings

## Summary

All three requirements are implemented. Mapping an install again to the same harness and account keeps its settings, an idle Token Pass window reads as `five_hour`, and an account with a gateway card is named Vercel AI Gateway. The root typecheck was not run.

## Changes

- `accounts map` starts from the saved entry when the instance id, harness and account key match. Passed flags replace their fields and `--env KEY=VALUE` merges over the saved `env`. Otherwise the entry is built from the flags, with the sibling `rootSandbox` default a new Claude install already had.
- `accounts map` takes `--usage-source vercel-ai-gateway` and `--env-file <path>`. Another usage source prints the allowed value and returns 2. A secret-looking path is refused and nothing is written.
- A saved `rootSandbox: false` is now kept. Before, mapping again dropped it.
- `vercelGatewayWindow` returns `five_hour`, 300 when `started_at` and `resets_at` are both null or absent.
- `summarizeAccount` gives a gateway account `providerKey: 'vercel'`, `harnessKey: null` and `productName: 'Vercel AI Gateway'`. `AI_PROVIDERS` has the `vercel` entry.
- The gateway fixture uses the same provider and product names.

## Changed files

- `cli/src/daemon/accounts-command.ts`
- `cli/src/daemon/accounts-command.test.ts`
- `cli/src/daemon/usage-readers.ts`
- `cli/src/daemon/usage-readers.test.ts`
- `cli/src/daemon/usage-collector.test.ts`
- `sdk/src/usage-summary.ts`
- `sdk/src/usage-summary.test.ts`
- `sdk/src/shared/ai-branding/identity.ts`
- `src/features/usage/usage-fixtures.ts`
- `src/features/usage/usage-sheet.test.tsx`

## Verification

| Check | Result |
| --- | --- |
| `sdk`: `vitest run --maxWorkers=2 src/usage-summary.test.ts src/gateway-usage.test.ts` | Passed 42 tests in 2 files. `usage-summary.test.ts` passed its 25 again after formatting |
| `sdk`: `vitest run -c vitest.shared.config.ts --maxWorkers=2 src/shared/ai-branding` | Passed 55 tests in 6 files |
| `cli`: `vitest run --maxWorkers=2` on `accounts-command`, `new-install-setup`, `usage-readers`, `usage-collector`, `accounts`, `claude-profile-mcp` and `usage-snapshot` tests in `src/daemon` | Passed 157 tests in 7 files |
| Root: `vitest run -c vitest.config.ts --maxWorkers=2 src/features/usage src/features/fleet` | Passed 136 tests in 18 files |
| `sdk`: `tsc --noEmit` with `--max-old-space-size=4096` | Passed |
| `cli`: `tsc --noEmit` with `--max-old-space-size=4096` | Passed |
| `git diff --check` | Passed |
| Root typecheck | Not run: the orchestrator runs it on another machine |

The `sdk` build was not run: the tests and typechecks read its source through the `projects-source` condition.

## Deviations

- `usage-collector.test.ts` expected `unknown` for a window with neither time. It now expects `five_hour`, 300, as the Brief's table and the idle window Decision require.
- `usage-sheet.test.tsx` expected the group name `DeepSeek` from the fixture. It now expects `Vercel AI Gateway`.
- A saved `configDir` can start with `~`, so `accounts map` expands it before MCP setup. A test covers this.
- Both typechecks ran out of the default 2 GB heap when run together. They passed one at a time with a 4 GB heap.

## Known limitations

- Limit titles still follow the account's stored provider, so a gateway account stored as `anthropic` would title its 5-hour limit `Current session`.
- An idle window is misnamed until first use if Vercel adds a tier with another window length.
- `cli/README.md` does not list the two new flags; it is outside this Brief's scope.
