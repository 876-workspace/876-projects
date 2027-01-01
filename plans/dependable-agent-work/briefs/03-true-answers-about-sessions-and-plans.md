# True answers about sessions and plans

Issues: PROJ-1562, PROJ-1565, PROJ-1569, PROJ-1568, PROJ-1567, PROJ-1622, PROJ-1623, PROJ-1626. Report: `reports/03-true-answers-about-sessions-and-plans.md`.

## Objective

Reads about sessions, to-dos and plans match the stored records, and an import finishes what it starts.

## Scope

- `apps/api/src/modules/agent-sessions`: `retrieve` in `agent-session.service.ts`, the live list
- `apps/api/src/modules/work-handoffs`
- `cli/src/integration/hook-run.ts` and `hook-todos.ts`, the line at the start of a session and the reminder
- `apps/api/src/modules/delivery/delivery.execution-sweep.ts` and `apps/api/src/modules/execution-requests`, for launches that never started
- `apps/api/src/modules/run-tasks/run-task.serializers.ts`
- `apps/api/src/modules/delivery/delivery.plan-import.ts`

## Faults to repair

| Issue | Fault | Where | What is wrong | Wanted |
| --- | --- | --- | --- | --- |
| PROJ-1562 | Unchanged revision of a session whose activity changed | `agent-session.service.ts:2304`, `retrieve`; test `session-tree.integration.test.ts:258` | Time alone removes `activity` from the answer, and the revision does not cover that. | A new revision, or the same answer. |
| PROJ-1565 | Live list larger than its limit | `live-records.integration.test.ts:411` | The size test fails on the unchanged branch. | The answer fits within its limit. |
| PROJ-1569 | Late report of a cloud agent stored twice | `apps/api/src/modules/work-handoffs`; test `work-handoffs.settlement.integration.test.ts:332` | A report that is sent after its item is finished appears twice in its session. | One report for each item. |
| PROJ-1568 | To-do shown as completed although its worker was killed | `run-task.serializers.ts:37` | The order of states does not name `killed` and `quota-exhausted`. When neither stands alone, the first row decides. | The state of the worker that failed. |
| PROJ-1567 | Import of a plan that stops halfway | `delivery.plan-import.ts:2514` with `moveExecution` at 410 | A report that says complete for a killed, interrupted or canceled execution asks for a change that is refused, and the error ends the import. | A conflict entry for that report, and the rest is imported. |
| PROJ-1622 | Ended orchestrator stays in the live view because of a launch that never started | `delivery.execution-sweep.ts`, `endNeverStartedExecutions`; `live-record.repository.ts`, `queuedLaunches` and `agentCounts` | 15 launches stood as queued for days and weeks, and kept seven ended orchestrators in view. | The launch ends by itself with a reason, and the orchestrator leaves. |
| PROJ-1623 | Open chat without work stays in the live view for days | `live-record.service.ts`, the choice of roots | A process that is only open keeps an orchestrator in view. | It leaves after some hours and returns with its next activity. |
| PROJ-1626 | Workers and sub-agents without a current to-do list | `cli/src/integration/hook-run.ts:353`, `todoReminderText` | Only a session without a parent hears about its list, and only it gets a reminder. | Every agent hears it once at its start and gets one reminder when the list is missing or old. |

Confirm each one in the code first. Where an entry is not true any more, write that in the report and change nothing for it.

## Current code

Three database tests fail on `main` and hide new faults: `session-tree.integration.test.ts:258`, `live-records.integration.test.ts:411` and `work-handoffs.settlement.integration.test.ts:332`. The first was seen within an hour of midnight UTC; its data follow the clock.

`retrieve` builds the revision from ids, parents, states, attempt numbers and digests of the rows. What time alone removes from the answer, such as `activity`, is not in it.

## Target design

1. Revision: put into it what the answer shows after time has done its work, by the same function that decides about showing the activity. Reading an unchanged session still answers 304 without loading the whole session.
2. Live list: find which field grew. Shorten the answer. Raise the limit only when each field is needed, and then say so in the test.
3. Late report: read the two stored rows. If the service writes a second report for the same item, make the write idempotent by item. If the test is out of date, correct the test and say what changed it.
4. To-do: the state of the worst worker wins. Order: running, queued, then all ended without success (failed, killed, out of quota, interrupted, canceled), then completed. Use the shared list of ended statuses so that a new one cannot be forgotten.
5. Import: before the first write, each report is held against the present status of its execution with `canTransitionExecution`. A report that cannot be applied becomes a `conflict` entry with the path and both states, and the import goes on. The dry run shows the same entries. A failure after the first write still says what was written.
6. Launches that never started: `endNeverStartedExecutions` leaves out each execution whose request in `projects_run_dispatch_items` is still open. Nothing in this function ends such a request, so both can wait for each other for ever. Confirm this, and look for the other reasons: the limit of a batch, a Run that is closed, a sweep that no read starts. A launch ends after a day, and after 15 minutes when its orchestrator has ended. Its request, its claim and its command end with it, in one transaction. An orchestrator whose queued launches have all ended leaves the view like any ended one.
7. Quiet orchestrators: one without a call or turn of its own for 12 hours, and without a running or queued agent below it, is not part of the live list. Its session is not ended, and its next activity brings it back. The list says how many such quiet sessions there are, in one number. A heartbeat of the process is no activity. Use one constant, and the same rule for the web app, the command line and the tools.

## Tests to write

| Case | Expected |
| --- | --- |
| The same session read before and after its activity is too old | Another revision |
| The same session read twice without a change | 304 |
| One completed and one killed worker, in both orders | killed |
| Import with a complete report for a killed execution | One conflict, all else imported |
| Dry run of the same import | The same conflict |
| A late report sent twice | One report |
| Start of a worker and of a sub-agent, for each harness with a hook at the start | One sentence about the to-do list, no longer than the present line plus 200 characters |
| A worker without a list after 10 calls | One reminder, not a second one within the time that holds for orchestrators |
| A queued launch whose request is open, its orchestrator ended 20 minutes ago | Both end with a reason, the claim is free, the orchestrator is gone from the list |
| The same with an orchestrator that still works, after an hour | It stays |
| A chat without activity for 13 hours and with a fresh heartbeat | Not in the list, one in the number of quiet sessions |
| The same with a running worker | In the list |
| Its next call | In the list again, the same session |

## Constraints

Phase 2 changes the end of a session in the same service, and the shared list of ended statuses. Keep to `retrieve`.

## Acceptance criteria

- [ ] The three failing tests pass five times in a row, also with the clock set near midnight UTC.
- [ ] An import never answers with an error after it has written, unless the database fails.
- [ ] Each fault of the table is repaired, or the report says why not.

## Verification

`pnpm test:api:delivery-db` and the other database tests with PostgreSQL, the changed test files, and the typecheck of `apps/api`.
