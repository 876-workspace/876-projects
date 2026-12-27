# Session tests under load

Issue: PROJ-1216. Report: `reports/19-session-tests-under-load.md`

## Objective

Two tests pass also when the whole suite runs.

## Scope

- `cli/src/session-updates.test.ts`
- `mcp/src/agent-session-tools.test.ts`: only the test "resolves projectKey from .876/project.json on session.start and rejects invalid manifests"
- the test file beside each of them

## Current code

- Both fail only when the whole suite runs, and pass alone.
- Both use the state files of a session and `withSessionStateLock`. Read its waiting time and its limit in the SDK (`agent-session-state`).
- `session-updates.test.ts` counts calls in a loop of 3,600 steps with file access in each.

## Requirements

1. Make load with `pnpm --dir cli exec vitest run src/session-updates.test.ts src/daemon --maxWorkers=2`, and see which `expect` fails or if it is the time limit of the test.
2. When it is the time limit, give that one test a longer limit, or fewer steps that prove the same. Do not raise the limit for all tests.
3. When a test shares a folder or a variable of the environment with others, give it its own and restore it afterwards.
4. Do not change code outside the two test files.
5. When you cannot make it fail, say so and change nothing.

## Tests to write

- None beside the changed ones. Run each five times under the load above.

## Verification

`pnpm --dir cli exec vitest run src/session-updates.test.ts --maxWorkers=2`. And `pnpm --filter @876/projects-mcp exec vitest run src/agent-session-tools.test.ts --maxWorkers=2`. Read `guidance/worker-rules.md` of this plan first.
