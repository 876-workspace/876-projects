# Runs and Issues closed by the state of their work

Issues: PROJ-1485 and PROJ-1456. Branch: `fix/run-closing`. Report: `reports/01-runs-and-issues-closed-by-the-state-of-their-work.md`

## Objective

A finished Run closes by itself, and an Issue whose work was cancelled or failed is never closed with a Run.

## Scope

- `apps/api/src/modules/delivery`: `delivery.run-auto-close.ts`, `delivery.run-auto-close.repository.ts`, `delivery.run-closeout.ts` and the place that runs scheduled work
- their tests

## Current code

- `closeRunIfFinished(tenant, runId, { dryRun })` decides and closes. `closeFinishedRuns(organizationId, { dryRun, limit, cursor })` does it page by page for `eight76 runs close-finished`.
- Nothing asks again after the moment an Issue closed. A Run then stays open when a session looked alive, a Brief had no merged pull request, or a named Issue was open.
- `releaseLapsed` in `agent-session.service.ts` near line 3126 shows where the cleanup cycle of a tenant runs. Find how its timer is started, and how the other scheduled work of the API is.
- `closeDeliveredIssues` closes every Issue that the line "Issues:" of the merged pull request lists. The dry run names them without a reason.
- Another worker changes `classifyIssueKeys` in `delivery.run-closeout.ts` at the same time, on another branch. Leave that function as it is.

## Requirements

**Runs (PROJ-1485)**

1. The cleanup cycle asks `closeRunIfFinished` again for open Runs whose own Issue is done or canceled. At most once an hour for each tenant and at most 25 Runs each time, those not looked at for the longest first. Store no new column: if the order needs one, use the oldest `updatedAt`, and say in the report how a Run that stays open does not block the others.
2. When nothing but open Briefs or silent sessions holds such a Run, and no session of it gave a sign of life for 24 hours, it closes. Its open Briefs are recorded as not finished, with the reason that `completeRun` already accepts (`openBriefsReason`). A session that gave a sign of life in the last 24 hours always keeps the Run open.
3. A Run with an open named Issue stays open.
4. One Run that fails does not stop the others, and is logged as today.

**Issues (PROJ-1456)**

5. Finalize does not close an Issue when the last worker execution on it ended as cancelled or failed and no later one completed. An Issue without any worker execution is closed as today, because a person or the orchestrator may have done the work.
6. Such an Issue stays open. The step names it with the reason: "PROJ-12 stays open: its last work was cancelled."
7. The dry run says for each Issue what happens and why: closes, already closed, stays open, or not found.

**Both**

8. No new route, no migration, no new setting. Never end a live session here.

## Tests to write

| Case | Expected |
| --- | --- |
| Issue done, one open Brief, last sign of life 25 hours ago | The Run closes, and the Brief is recorded as not finished |
| The same, 23 hours ago | Stays open |
| A named Issue is open | Stays open |
| 30 such Runs | 25 in the first cycle, the other 5 in the next |
| The listed Issue has a cancelled last execution | Stays open with the reason, and the others close |
| A cancelled execution and a later completed one | Closes |
| The dry run | A reason for each Issue, and nothing is written |

## Verification

`pnpm --filter @876/projects-api exec vitest run src/modules/delivery --maxWorkers=2` and the typecheck of the API with `NODE_OPTIONS=--max-old-space-size=6144`. Do not commit.
