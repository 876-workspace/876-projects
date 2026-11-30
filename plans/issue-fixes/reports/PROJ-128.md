# PROJ-128 report

## Outcome
No code change. All three expectations are already implemented on this branch, with tests. Nothing was left to fix, so no failing-before/passing-after test could be added.

## Work performed
Traced each expectation to its owner and ran the covering tests.

## Changes
None.

## How it works now
- Clean daemon environment: `cli/src/daemon/commands.ts` (`daemon run`) calls `dropSessionEnv(process.env)` from `sdk/src/agent-daemon/clean-env.ts` before workers launch.
- Missing 876 MCP warning: `cli/src/daemon/preflight.ts` (~1654-1752) warns when a Claude profile's config has no, or a broken, 876 MCP server. Covered by `claude-profile-mcp.test.ts`.
- Worked workers leave `starting`: `engine.ts` `hasWorked` (report file exists or files changed since baseline) marks the worker running; `classifyExit` (`classify.ts`) does not return `startup_failed` when `worked`; `reportReady` is collected at exit.

## Verification
- `eight76 heavy --class test -- pnpm vitest run src/daemon/classify.test.ts src/daemon/claude-profile-mcp.test.ts --maxWorkers=1` (cli): 2 files, 32 passed. Observed.
- `... pnpm vitest run src/agent-daemon/clean-env.test.ts` (sdk): 2 passed. Observed.
- `... pnpm vitest run src/daemon/engine.test.ts -t "report|work"` (cli): 23 passed, 1 failed, 27 skipped. Observed.

## Not done
The failing test is "reports a live managed worker whose observer registration was refused as running ... exits cleanly as exited" (`engine.test.ts:2133`): expected `endClass: 'ok'`, got `'crash'`. It involves the `no-work` rule from PROJ-226 (`classify.ts`), not changed here. I did not investigate or fix it (outside this issue). It should be filed as its own issue.
