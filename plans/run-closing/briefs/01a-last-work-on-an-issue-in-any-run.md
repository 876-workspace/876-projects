# Last work on an Issue in any Run

Issue: PROJ-1456. Branch: `fix/run-closing`. Report: `reports/01a-last-work-on-an-issue-in-any-run.md`

## Objective

Finalize looks at the last work on an Issue, whichever Run it was in.

## Scope

- `apps/api/src/modules/delivery/delivery.run-closeout.repository.ts`: only `lastWorkerResult`
- `apps/api/src/modules/delivery/delivery.run-closeout.ts`: only its call
- `apps/api/src/modules/delivery/__tests__/delivery.run-closeout.test.ts` and `delivery.run-auto-close.integration.test.ts`

## Current code

- The changes of Brief 01 are in this checkout, reviewed and not committed. Keep them.
- `lastWorkerResult(tenantId, runId, assignedIssueId)` finds the last ended worker execution of the Issue in the Run that is finalized.
- When a worker was cancelled in this Run and another one completed the Issue in a later Run, finalize keeps the Issue open. That is wrong.

## Requirements

1. Leave the Run out of the question: `lastWorkerResult(tenantId, assignedIssueId)`.
2. A worker of any Run counts, by the time it ended. Everything else of the function stays.
3. When a worker execution on the Issue is still queued or running, the Issue stays open too: "PROJ-12 stays open: work on it is still running." The session that finalizes and its parents do not count, because they have no `parentExecutionId` or are not assigned to the Issue as a worker.

## Tests to write

| Case | Expected |
| --- | --- |
| Cancelled in this Run, completed later in another | Closes |
| Completed in this Run, cancelled later in another | Stays open with the reason |
| A worker is running on it | Stays open with the reason |

Write the first two in the integration test, because the question is asked in the database. It is skipped without a database; the orchestrator runs it.

## Verification

`pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.run-closeout.test.ts --maxWorkers=2` and the typecheck of the API with `NODE_OPTIONS=--max-old-space-size=6144`. Do not commit.
