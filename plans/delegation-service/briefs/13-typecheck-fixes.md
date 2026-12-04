# Typecheck fixes

Issue: PROJ-281. Fix these type errors in this worktree. Change only these lines and what they need. Do not commit.

`cli` (`npx tsc --noEmit -p cli`):
- `cli/src/cli.ts:1529`: `string | undefined` passed where `string` is required.
- `cli/src/daemon/keepalive-command.ts:118`: `string | null | undefined` where `string | undefined` is required.
- `cli/src/daemon/usage-collector.ts:69`: `options` is not defined (a runtime crash). Pass the value in from the caller.

`sdk` test files (`npx tsc --noEmit -p sdk`):
- `sdk/src/agent-lineage.test.ts:391-392`: fixture type doesn't match the parameter type.
- `sdk/src/daemon-commands.test.ts:355`: `result` doesn't exist on the union; narrow it first.

Checks: rerun both `tsc` commands with `NODE_OPTIONS=--max-old-space-size=4096` and the vitest files next to each changed file with `--maxWorkers=1`. Read nothing else.
Report: three lines in `plans/delegation-service/reports/13-typecheck-fixes.md`.
