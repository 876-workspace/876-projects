# Clean exits at session end and in the daemon

Issue: PROJ-1416. Report: `reports/06-clean-exits-at-session-end-and-in-the-daemon.md`

## Objective

Finished work is never recorded as failed because its report is missing. This closes the two points Phase 2 left open. Follow D01 and `guidance/01-worker-rules.md`. Read `reports/02-worker-outcome-launches-and-claims.md` first.

## Scope

- `apps/api/src/modules/agent-sessions/agent-session.service.ts`
- `cli/src/daemon/engine.ts`
- `cli/src/daemon/recovery-report.ts`
- `apps/api/src/modules/work-handoffs`
- `cli/src/integration/integration.test.ts`

`cli/src/integration/hook-run.ts`, `machine-monitor.ts` and `observer.ts` belong to Phase 3, which is still running.

## Today

- `end` in `agent-session.service.ts` (search for `row.parentExecutionId && outcome === 'completed'`) stores a child's `completed` as `failed` when it has no final report.
- `engine.ts` (near line 4421) sends `classification.outcome` to end the session, and it is `failed` for exit code 0 without a report.
- `buildRecoveryReport` in `recovery-report.ts` (near line 283) writes a final report with result `failed` for a clean exit without changed files.
- Six tests failed before this plan: three in `work-handoffs.agent-items` and three in `cli/src/integration/integration.test.ts`. Phase 5 has changed the second file since, so run it first.

## Requirements

1. The outcome a child gives stands. `completed` without a final report stays `completed`. A final report still wins: `failed` gives `failed`, `partial` gives `handed_off`. The parent's notice says that no report was filed.
2. The daemon sends `handed_off` for exit code 0 without a report. A non-zero exit, a kill, a lost process, a failed start, a usage limit and a refused sign-in keep their outcome.
3. The daemon's own report for a clean exit has status `partial` and result `partial`, also without changed files, and says "exited with code 0 without a report. Review the working tree." It never replaces a report of the worker.
4. The server and the daemon agree whichever writes first. One notice reaches the parent.
5. A Brief is not completed by a session without a final report. That is as today: check it.
6. Find the cause of each old failing test and repair the code or the test, whichever is wrong. Say which in the report. Do not raise a timeout or skip a test.

## Cases to test

| Case | Outcome | Brief |
| --- | --- | --- |
| Child ends `completed`, no report | `completed` | Open |
| Child ends `completed`, final report `failed` | `failed` | As today |
| Exit 0, no report, daemon first, then server | `handed_off` | Open |
| The same, server first | `handed_off` | Open |
| Exit 1, no report | `failed` | Open |
| Usage limit | As today | Open |

## Verification

The changed tests, the six old ones among them, and the typechecks of `apps/api` and `cli`.
