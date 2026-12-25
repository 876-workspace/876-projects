# Sign-in check for installs with an API key

Issue: PROJ-1354 · Report: `plans/runs-left-open/reports/02-sign-in-check-with-an-api-key.md`

## Objective

A Codex install with `apiKeyEnv` launches when its key is present, and is refused with a clear message when it is not.

## Current code

- `cli/src/daemon/launch-recipe.ts`, about line 262: `route.authCheck ?? getHarnessAuthCheckCommand(route.harness)`.
- `cli/src/daemon/usage-preflight.ts`: `getHarnessAuthCheckCommand` returns `codex login status`, which prints "Not logged in" for a provider that uses an API key.
- `cli/src/daemon/launch-target.ts`, about line 328, copies `authCheck` from the install to the route. `apiKeyEnv` and `envFile` are fields of the install (`accounts.ts`, about line 117).

## Requirements

- [ ] Copy `apiKeyEnv` to the route beside `authCheck`.
- [ ] Choose the check in this order:

| Install | Check |
| --- | --- |
| Has `authCheck` | That command, as today |
| Has `apiKeyEnv` | The variable has a value in the environment the worker will get, `envFile` included. Run no command |
| Neither | The harness command, as today |

- [ ] When the key is missing, the message names the variable and the env file. It never prints a value.
- [ ] Test all three rows and the missing key.

## Constraints

Follow `AGENTS.md`. Change nothing else. Don't commit, push or start other agents.

## Verification

- `cd cli && npx vitest run src/daemon/launch-recipe-builder.test.ts src/daemon/usage-preflight-command.test.ts`, plus the test file you add to
- `cd cli && pnpm typecheck`

## Deliverables

The uncommitted change and the report.
