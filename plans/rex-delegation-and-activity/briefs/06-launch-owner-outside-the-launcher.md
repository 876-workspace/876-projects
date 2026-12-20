# Launch owner outside the launcher

Issue: PROJ-1064. Base: `feat/rex-max-runtime` (PR #491). Branch: `feat/rex-launch-owner`.

## Why
`startDelegation` in `cli/src/daemon/delegations.ts` handles Rex at ~1178 and returns at ~1285, before `engine.launch`. Everything before that branch is launcher code that PROJ-1003 deletes, and Rex depends on it.

## Target
Create `cli/src/daemon/launch/` and move (not copy) these into focused modules that both the process path and the Rex path call. `delegations.ts` keeps only orchestration.
| Module | Moves from |
| --- | --- |
| `access.ts` | `delegation-access.ts` policy check, route clamp, unverified-access refusal (used `delegations.ts:694-700`); `resolveLaunchCapabilities` `delegations.ts:136-183` |
| `token.ts` | delegation token issue, TTL from max runtime and refresh `delegations.ts:1030-1060` |
| `reject-reasons.ts` | typed reject reasons `delegations.ts:512-545`, plus a mapping from `RexLaunchError` kinds (`rex-runner.ts:21-27`) onto `unauthorized` / `invalid-credentials` / `invalid-config` |
| `worker-prompt.ts` | Brief load and preamble `delegations.ts:233-270,1077`, continuation note / goal / Brief body fallback `1078-1085`, prompt guard `939` |
| `worker-env.ts` | `PROJECTS_*` env builder `1111-1121`, child env hygiene `child-env.ts`, Codex MCP env forwarding `1195` |
| `route.ts` | entry points for route and effort resolution (`launch-target.ts:79,94,138,351`) and model, binary, login and install checks (`preflight.ts`) as called from `delegations.ts:1170-1176`; keep `preflight.ts` and `launch-target.ts` where they are, only the call sites move |

Then make the Rex branch call each module explicitly, in the same order as the process path, so removing the process path later leaves Rex whole. Add a test per module and one test in `delegations.test.ts` asserting a Rex launch runs access, token, prompt, env and route steps.

## Rules
- Pre-launch: move code, do not wrap it; no compatibility re-exports, no version fields.
- Do not commit. Write the report to `plans/rex-delegation-and-activity/reports/<this file name>`: summary, changed files, checks run with results, deviations.
- Checks: scoped vitest for the files you touch (`pnpm --filter ./cli exec vitest run <paths>`), `pnpm --filter ./cli typecheck`, `pnpm check:architecture`.
- Audit with file and line references: `plans/rex-delegation-and-activity/reports/delegation-parity-audit.md`.
