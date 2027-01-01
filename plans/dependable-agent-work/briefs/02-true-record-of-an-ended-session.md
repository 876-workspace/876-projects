# True record of an ended session

Issues: PROJ-1552, PROJ-1558, PROJ-1560, PROJ-1564, PROJ-1563. Report: `reports/02-true-record-of-an-ended-session.md`. Follow D03.

## Objective

What 876 stores about the end of a session is what happened: open to-dos, the reason, and one spelling of its status.

## Scope

- `apps/api/src/modules/agent-sessions`: the end of a session in `agent-session.service.ts`, and `agent-session.repository.ts`
- `apps/api/src/modules/delivery`: `delivery.repository.ts` (takeover), `delivery.finalization-repository.ts`, `delivery.runtime-service.ts`, `delivery.notice-service.ts`, `delivery.execution-sweep.ts`, `delivery.lifecycle.ts`
- `apps/api/prisma`: one migration
- `sdk/src/agent-end-reason.ts` and the status types

## Faults to repair

| Issue | Fault | Where | What is wrong | Wanted |
| --- | --- | --- | --- | --- |
| PROJ-1552 | Open to-dos marked as done when a session completes | `agent-session.service.ts:2927` | `end` with `completed` sets every open to-do and its attempt to completed. | Decision D03. |
| PROJ-1558 | Takeover and closing of a delivery leave no readable end reason | `delivery.repository.ts:4851` and `delivery.finalization-repository.ts:526` | Both store free text. `parseEndReason` in `sdk/src/agent-end-reason.ts` knows only its own list and answers null. | A reason from the list, with the text as its detail. |
| PROJ-1560 | Detail of an end dropped when no reason is sent | `delivery.runtime-service.ts:523` | `endDetail` is used only together with `endReason`. | The detail is stored, or the call is refused. |
| PROJ-1564 | Unfiltered text in notices about stopped workers | `delivery.notice-service.ts:282` to `296` | Only the branch of a failed start sends `reasonText` through the filter. The other branches put it into the notice as it came. | Each branch filters the text. |
| PROJ-1563 | Two spellings of the status of a canceled execution | `agent-session.repository.ts:730`, `:744` and `delivery.execution-sweep.ts:110` store `cancelled`; other delivery code stores `canceled` | Nothing in the database or the types prevents the second spelling. | One spelling in the database, the types and the code. |

Confirm each one in the code first. Where an entry is not true any more, write that in the report and change nothing for it.

## Current code

- `end` computes `taskStatus = outcome === 'completed' ? 'completed' : 'skipped'` and writes it to every open `runTask` and `runTaskAttempt` of the session.
- Since the plan `dependable-agent-tools`, an `end` can carry the last to-do list. That list is saved first, so what is still open afterwards is really open.
- `TERMINAL_EXECUTION_STATUS_LIST` holds both spellings for now.
- `formatEndReason` writes a reason with its detail, and `parseEndReason` reads it back.

## Target design

1. An open to-do becomes `skipped` at every end, also with `completed`. Its attempt gets the same. Nothing but the agent marks a to-do as done. Look at each reader of the counts (live view, Run, phase) and say in the report what changes for a person.
2. Takeover stores a reason that `parseEndReason` knows, with the id of the successor in its detail. Use a reason of the list if one fits, else add `taken-over` to `AGENT_END_REASONS` with its label and hint. Closing a delivery stores a reason only when it ends a session that was still open.
3. `endDetail` without `endReason` is refused by the schema with the name of the missing field. Check all callers in `cli` first.
4. `notice-service.ts` filters `reasonText` and `causeText` once, before the branches, so that a new branch cannot forget it.
5. The stored spelling is `canceled`, as in `END_REASON_COPY` and the delivery code. The migration rewrites `status` and `session_outcome` of old rows and adds a check constraint on the status column. The API accepts `cancelled` as an outcome of `projects_session end` from tools until they are rebuilt: the boundary translates it, in one place, and the changeset says that this line goes with the next release. Inside the code only one spelling remains.
6. Take raw SQL, partial indexes, triggers and the web app into the search for the old spelling. The compiler does not see them.

## Tests to write

| Case | Expected |
| --- | --- |
| A session with one pending and one finished to-do ends as completed | The first is skipped, the second stays done |
| Takeover of an open session | A reason with label, hint and the id of the successor |
| A runtime update with a detail and no reason | Refused, the field is named |
| A made-up key in the reason of a lost, canceled, killed and out-of-quota worker | Gone from the notice |
| The migration on rows of both spellings | One spelling, same number of rows, counts of ended sessions unchanged |
| `end` with `cancelled` from an old tool | Stored as canceled |

## Constraints

Calendar events and other parts with a status of their own are not in this phase. Name them in the report when they have the same fault.

## Acceptance criteria

- [ ] `git grep -n "'cancelled'"` in `apps/api/src`, `sdk/src`, `mcp/src`, `cli/src` and `src` finds only the one translation and foreign formats. The report lists what is left and why.
- [ ] The migration runs on a copy with rows, and a second run changes nothing.
- [ ] No list of ended statuses holds two spellings.
- [ ] Each fault of the table is repaired, or the report says why not.

## Verification

The tests of `agent-sessions` and `delivery`, the database tests with PostgreSQL, `pnpm check:database`, and the typecheck of every package.
