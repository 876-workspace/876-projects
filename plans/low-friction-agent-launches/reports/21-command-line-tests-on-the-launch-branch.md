# Command line tests on the launch branch

## Summary

Complete and uncommitted. The whole `cli` suite passes with main merged in: 214 files, 2,767 tests passed, 1 skipped. No failure was a product fault, so only tests changed.

- A real worker still gets its end class and exit code recorded. One that ends within 15 seconds without a report is recorded as `startup_failed` instead of `exited`.
- An offline worker still gets its task and Brief. They arrive on stdin, not in the argument list.

## Failures

| Failure | Cause | At fault | Change |
| --- | --- | --- | --- |
| Live capture, 5 tests | The fake workers end in about a second with no report, so they are failed launches (Brief 15, launch answers and launch rights). The tests looked only for an `exited` update. The branch's version set `failedLaunchMs: 0`, which main's version lacks. | Test | `failedLaunchMs: 0` restored in `runEngine` |
| Offline launch, 2 tests | The prompt moved to a private file read on stdin (Brief 17, finished fixes left on old pull requests, PR 533). The fake tool logged only its arguments. | Test | The fake tool logs stdin too |
| `heavy-socket.test.ts` type error | The branch added `typeName` to the session identity. | Test | `typeName: null` |
| `fleet-acceptance.usage`, U1 to U4, 4 tests (not in the Brief's list) | Brief 15: a quota refusal that ends at once is `startup_failed` and keeps its quota class. | Test | U1, U3 and U4 expect `startup_failed`. U2's successful second attempt sets `failedLaunchMs: 0`. |
| `commands.test.ts`, inactivity timeout (not in the list) | Brief 15: the 3 second writer files no report, so its end reason is `startup-failed`, not `no-work`. | Test | Expectation changed |
| `engine-board.test.ts`, deferred reservation (failed in 1 of 2 full runs before the fix) | The entry is `running` before the grant is acknowledged (`engine.ts`, `spawn` then `acknowledgeGrant`). The test is on main too. | Test | It also waits for the acknowledgement |

## Cases brought back or added

Brought back from the branch's versions of the four files:

- `executions-command.test.ts`: "prints the body, this execution's checks and the changed files" and "exits with 1 when there is no report" (Brief 18, missing MCP operations).
- `offline-launch.test.ts`: the check that the offline prompt is on stdin and not in the arguments, in "keeps offline headless Codex on standard access without an approval bypass" (Brief 17).

Added to the three privacy cases: the same stream from a worker that ends at once records `startup_failed`, `crash` and exit code 1, and no agent message is delivered.

Not brought back, because they check nothing new in this plan: the `executions show` output case, the three offline cases that call `commandDelegate` directly (main has `run` versions), and the heavy job admission case (main's version expects a queued worker, and passes).

No assertion was removed or loosened.

## Verification

The suite ran through `systemd-run --user` with every `PROJECTS_`, `CLAUDE` and `REX_` variable unset, 3 test workers.

| Check | Result |
| --- | --- |
| `pnpm typecheck` in `cli` | Passed |
| Whole `cli` suite, final run | 214 files passed; 2,767 passed, 1 skipped |
| The seven tests, 3 times | 7 passed each time |
| ESLint on changed test files | No errors; one unused-variable warning in the usage test, line 52 |

## Open points

Neither was changed; both are for the orchestrator to judge.

- **Plain output of a failed launch leaves the machine.** When a worker ends within 15 seconds without a report, its last plain output line, with secrets redacted, goes into the end detail and the recovery report, with live capture on or off. Brief 15 asks for this. It can be agent text for a tool that prints plain text. The privacy cases prove that streamed JSON messages stay out. Their plain stderr canaries stay out only for runs counted as longer than 15 seconds.
- **Rex tail can start mid-line.** `failedLaunch` in `runtimes/rex-forwarder.ts` cuts the output to its last 16,000 characters without dropping the partial first line. If nothing else is plain text, a fragment of a JSON event could become the failure reason. Found by reading the code; not reproduced. `readLogTail` in `daemon/processes.ts` already drops that line.
