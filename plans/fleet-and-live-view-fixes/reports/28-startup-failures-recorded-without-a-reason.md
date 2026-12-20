# Report: Startup failures recorded without a reason (PROJ-1113)

PR: https://github.com/876-workspace/876-projects/pull/531 (draft, into `main`, branch `fix/proj-1113-startup-failures-recorded-with`). Paused at the owner's request on 2026-12-20; work in progress.

## Summary

Cause found by reading code: `updateProcessRuntime` ended the Execution without copying the termination reason from the runtime binding, and wrote no timeline event, so `wait` and the board showed `reason=none`. The repository now writes both. The runtime service stores a reason for every `startup_failed` update (`startup-failed: <text>` when the launcher sent none). The delegate CLI records `command-not-accepted`, naming the machine and the wait, when a remote daemon never takes the launch command.

## Changed files

- `apps/api/src/modules/delivery/delivery.repository.ts`
- `apps/api/src/modules/delivery/delivery.runtime-service.ts`
- `sdk/src/agent-end-reason.ts`
- `cli/src/cli.ts`
- `cli/src/daemon/command-delivery.ts`, `cli/src/daemon/command-delivery.test.ts`

## Checks

- `command-delivery.test.ts`: 2 passed.
- API runtime tests: 61 passed, 1 failed (stale expectation in `delivery.runtime-service.test.ts`).
- Typechecks: agent-runtime, sdk and mcp 0 errors; projects-api 273, same as main.
- `pnpm check:architecture`: passed.

## Deviations

- Paused before finishing, at the owner's request; the PR is a draft.

## Left undone

- Update the failing runtime-service test and add API tests for the reason and timeline event.
- Give the Rex attempt launcher an end reason.
- Check the web timeline renders the new events.
