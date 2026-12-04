# Launch confirmation in delegate

Issue: PROJ-283
Repository: /root/wt/delegation-service (branch feat/delegation-service-defaults). Edit only there. Do not commit.
Phases 1 and 2 already changed `commandDelegateInner` in `cli/src/cli.ts`; build on them.

Read `AGENTS.md` first.

## Objective

`eight76 delegate` (without `--wait`) returns only when it knows whether the worker process is running,
queued, or failed to start, and tells the orchestrator how to wait for it.

## Current code

At the end of `commandDelegateInner` (`cli/src/cli.ts`, about lines 2300 to 2355), an admitted launch prints
`Started <profile> (<route>) on Brief <key> as task <id>. You will get a notice when it finishes; ...` and
`--json` reports `status: 'starting'`. Nothing checks for a process. The session record returned by
`api.projects.agentSessions.retrieve` carries `processStatus`, `runtime.pid`, `runtime.machineId`,
`launchFailed`, `state` and `endReason` (see `projects_session start` output for the shape).

## Target shape

1. After an admitted launch, poll the execution every 500 ms for up to `--confirm-timeout` (default 30 s,
   accepts `30s` or `2m`, `0` turns the check off):

   | Seen | Output | Exit code |
   | --- | --- | --- |
   | `processStatus` running with a `pid` | `Running <harness> (<route>) as pid <pid> on <machine>, execution <id>.` | 0 |
   | `launchFailed`, `startup_failed`, `exited` or `state` ended before running | `Worker <id> did not start: <reason>.` with the end reason or report title | 1 |
   | timeout with neither | `Worker <id> not confirmed running after <n>s; check eight76 children.` | 0 |

   On the local machine, also confirm the pid exists (`process.kill(pid, 0)`), and treat a missing pid as
   not running.
2. Replace `You will get a notice when it finishes` with the command to wait:
   `Wait with: eight76 wait <executionId>` (run it in the background in harnesses that support it).
3. `--json` gets `status: 'running' | 'queued' | 'failed' | 'unconfirmed'`, `pid`, `confirmedAt` and
   `waitCommand`.
4. Queued launches return at once, as today, with the hold reason and `waitCommand`.

## Constraints

Read-only polling: do not change how the daemon records exits (`fix/fleet-execution-state` owns that).

## Verification

- Unit tests for each table row with a mocked API, and for `--confirm-timeout 0`.
- Run `pnpm --dir cli exec vitest run src/cli.test.ts src/daemon/delegate-cli.test.ts` plus files you touch,
  and `pnpm --dir cli typecheck`. Report the commands and results.

## Deliverables

Code, tests and the Execution Report.
