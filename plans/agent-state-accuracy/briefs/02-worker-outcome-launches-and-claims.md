# Worker outcome, launches and claims

Issues: PROJ-1416, PROJ-1442, PROJ-1440. Report: `reports/02-worker-outcome-launches-and-claims.md`

## Objective

Finished work is recorded as finished, and what a dead session leaves behind closes with it. Follow D01 and `guidance/01-worker-rules.md`.

## Scope

- `apps/api/src/modules/agent-sessions/agent-session.repository.ts`
- `apps/api/src/modules/agent-sessions/live-record.repository.ts`
- `apps/api/src/modules/delivery/delivery.repository.ts`
- `apps/api/src/modules/issue-claims`
- `apps/api/src/modules/execution-requests/execution-request.service.ts`
- `cli/src/integration`
- `cli/src/commands/doctor.ts`

`agent-session.service.ts` belongs to Phase 4 and `hook-run.ts` to Phase 3. Keep out of both.

## Today

- `reconcile` in `agent-session.repository.ts` (near line 860) turns a worker that exited without a final report into `failed`, whatever the exit code and whatever outcome the worker gave. On 2026-12-26 three finished workers were recorded so. One had called `projects_session end` with `completed`, and the call was accepted.
- `eight76 mcp sync` and `eight76 doctor` do not notice when `/root/.local/bin/876-projects-mcp` starts another checkout than the current tools. That was the first cause of those refused reports.
- `queuedLaunches` and `agentCounts` in `live-record.repository.ts` count every open row of `projects_run_dispatch_items`. A launch whose parent ended days ago keeps the parent in the live view.
- `liveClaimWhere` in `issue-claim.reads.ts` keeps a claim while its execution is open. Three sessions stopped four and seven days ago and never ended: PROJ-992 `agex_01a28f80d01d…`, CORE-180 `agex_01a29f871f46…` and `agex_01a29f893a7f…`. The stale rule in `reconcile` passes them over. Find out why: `runtimeBinding: null`, the parent, or the machine.

## Requirements

1. The outcome a worker gave when it ended its session stands. An exit after it never changes it.
2. A worker that exits with code 0, without a report and without an outcome, gets an outcome that says the result is not known and must be reviewed. Use an existing one: `handed_off` with status `completed`, as a partial report does today. The synthetic report says "exited with code 0 without a report. Review the working tree." Its `result` is `partial`, not `failed`.
3. A non-zero exit, a lost process and a failed start stay `failed`.
4. The parent still gets one notice for each case, with the matching words.
5. `eight76 doctor` reports a wrapper that starts another checkout than the installed command line, and `eight76 mcp sync` repairs it. Compare resolved paths, not versions.
6. When a session ends, its launches that have not started are canceled with the reason that the session ended. A launch taken over by another session stays. So does a launch whose worker is starting or running.
7. Old open launches under ended sessions close by the same rule at the next reconcile, at most 50 at a time as the others do.
8. A session with a binding whose process is gone, or whose machine has not reported it for the stale time, ends in `reconcile`, and its claim with it. A session on a machine that is offline for less than that time stays open.
9. A claim needs no expiry of its own.

## Cases to test

| Case | Result |
| --- | --- |
| Session ended `completed`, then exit 0 or 1 | `completed` |
| Exit 0, no report, no outcome | Completed, `handed_off`, partial synthetic report |
| Exit 1, no report | `failed` |
| Parent ends with a queued and a running child | Queued canceled, running untouched |
| Queued child moved to another live session | Stays |
| Binding connected, no signal for four days | Session ended, claim gone |
| Machine offline for ten minutes | Session and claim stay |

## Verification

The changed tests, database tests of `reconcile` among them, and the typechecks of `apps/api` and `cli`.
