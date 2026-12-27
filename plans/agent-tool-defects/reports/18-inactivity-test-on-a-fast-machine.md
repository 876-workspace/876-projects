# Inactivity test of eight76 wait

## Summary

No source change was needed. Commit `bba663dc2` (`fix(daemon): sample run-log activity on the poll timer`) already repaired the machine-dependent failure, and it is an ancestor of both the Brief base `988345e0b` and current HEAD.

The printed exit code `2` was a wait timeout, not an inactivity timeout. Before the fix, the test daemon connected to the host's real Rex server. On powerhouse, that server exposed 6 to 10 live `agex_*` blocks. `RexForwarder` adopted them (`cli/src/runtimes/rex-forwarder.ts:1151-1173`), `runDaemon` supplied their count as `externalWorkers` (`cli/src/daemon/index.ts:738`), `Engine` counted them against `maxWorkers: 3` (`cli/src/daemon/engine.ts:2032-2038`), and `admitEntry` queued `agex_active_writer` with `MACHINE_AT_CAPACITY` (`cli/src/daemon/engine.ts:2625-2637`; `cli/src/daemon/queue.ts:38-39`). `commandWait` skips inactivity detection while a worker is queued (`cli/src/daemon/commands.ts:1336-1341`) and returns `2` from the timeout path (`cli/src/daemon/commands.ts:1374-1375`). A temporary reproduction with the real Rex client and no test-client stub returned exit code `2` after `8002` ms with `timedOut: true`, `reason: "timeout"`, `executionId: "agex_active_writer"`, and `admission: { decision: "queued", reasonCode: "MACHINE_AT_CAPACITY", reason: "8 workers running or starting (limit 3)", numbers: { workers: 8, maxWorkers: 3 } }`.

The existing fix injects a stub `rexClient` in `cli/src/daemon/commands.test.ts:60-67`, keeping the test daemon isolated from host Rex sessions. It also samples run-log growth on the poll timer in `cli/src/daemon/engine.ts:1049-1052` and `cli/src/daemon/engine.ts:3327-3358`, so a slow process-table scan cannot leave `lastActivityAt` stale and falsely report an active writer as inactive.

## Changes

None. The test still fails if an active worker is reported as inactive because it asserts `endReason: 'startup-failed'` and that `waitReason` is not `inactivity-timeout` (`cli/src/daemon/commands.test.ts:1428-1430`).

## How it works now

The test daemon in `cli/src/daemon/commands.test.ts` receives the stub `rexClient`, so `RexForwarder.runningCount()` stays zero and host Rex sessions cannot consume the test daemon's three worker slots. The poll timer in `cli/src/daemon/engine.ts` calls `sampleLogActivity()` before `poll()` and records run-log growth as activity, keeping an active writer live even when a process-table scan is slow. `commandWait` still checks inactivity only for non-queued workers and reports the failed launch with exit code `1`, while a genuinely silent worker produces `waitReason: 'inactivity-timeout'`.

## Changed files

None. `cli/src/daemon/commands.test.ts` is unchanged.

## Verification

Ran from `/root/wt/pd-cli`.

| Check | Result |
| --- | --- |
| `pnpm --dir cli exec vitest run src/daemon/commands.test.ts -t "does not trigger inactivity-timeout" --maxWorkers=1` | observed: passed (exit 0); 1 test, 55 skipped; 15.17s. |
| Same targeted test with `--reporter=verbose` | observed: passed (exit 0); 1 test, 55 skipped; test 4.26s, total 16.20s. |
| Ten consecutive runs of `pnpm --dir cli exec vitest run src/daemon/commands.test.ts -t "does not trigger inactivity-timeout" --maxWorkers=1 --reporter=dot` | observed: passed; 10 of 10 runs, each 1 test passed and 55 skipped; 14.82s to 19.21s per run. |
| `pnpm --dir cli exec vitest run src/daemon/commands.test.ts --maxWorkers=2` | observed: passed (exit 0); 1 file, 56 tests; 56.89s. |
| Typechecks, lint, formatter, build, full CLI suite | not run: the Brief named only the target test repetition and `commands.test.ts` verification. |

876 workflows:

- observed: the initial `projects_context` calls timed out at the default 12-second MCP timeout; retrying the local stdio MCP server with `PROJECTS_MCP_TOOL_TIMEOUT_MS=60000` succeeded and recorded this worker on the Brief.

## Deviations

None.

## Known limitations

No source change was made because the defect was already repaired before this attempt. Typechecks, lint, build, and the full test suite were not run because the Brief named only the focused `commands.test.ts` checks.

## Follow-up actions

None for this Brief.
