# T3 and plain-shell launch path

Issue: PROJ-1071. Base: `feat/rex-launch-owner` (Brief 06). Branch: `feat/t3-launch-path`.
Blocked by open Decision D25 (`plans/rex-execution-runtime/decisions/D25-t3-and-plain-shell-launch-path.md`). Do not start until the owner answers; this Brief follows the recommended default.

## Current code
T3 launch: `daemon/runtimes/t3.ts`, shares preamble and token code in `delegations.ts:960-1020`; cancel via `cancelT3Delegation` (`index.ts:847`). Plain shell: `--runtime none` uses the process path through `engine.launch` (`delegations.ts:1285+`); `rex-runner.ts` `REX_UNAVAILABLE_HINT` points users to it.

## Target (recommended default)
- T3 calls the `launch/` modules from Brief 06 (access, token, worker prompt, worker env) instead of `delegations.ts` internals, so it survives PROJ-1003.
- Remove the `none` runtime option from the CLI, MCP delegate tools, SDK types and `cli/README.md`.
- Rewrite `REX_UNAVAILABLE_HINT` to tell the user how to install or start Rex (`rex server run`) and to run `eight76 doctor`.
- Tests: T3 launch still issues a token and preamble through `launch/`; `--runtime none` is rejected as an unknown option; hint text.

## Rules
- Pre-launch: delete, no aliases. Do not commit. Report to `plans/rex-delegation-and-activity/reports/13-t3-and-plain-shell-launch-path.md`.
- Checks: scoped vitest for touched files, `pnpm --filter ./cli typecheck`, `pnpm check:architecture`.
