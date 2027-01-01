# Findings: True record of an ended session

None is urgent. Each one was read in the code, not run, except the tests in the last entry.

## A worker that Rex cancels keeps an end reason nobody can read

- **Where:** `apps/api/src/modules/delivery/delivery.repository.ts:3026`, sent by `cli/src/runtimes/rex-forwarder.ts:1056`.
- **What is wrong:** the forwarder sends `terminationReason: 'cancelled'` and the server stores that word. `parseEndReason` knows `canceled` only and answers null, so the live view has no reason for the end.
- **Should be:** `canceled`, with the reason of the person who canceled as its detail. The server compares the word, so both sides change together.
- **Sure:** yes, from reading both sides.

## A Rex worker that fails after its startup keeps free text as its reason

- **Where:** `cli/src/runtimes/rex-forwarder.ts:1106`.
- **What is wrong:** after the startup window the forwarder sends `Exited with code 1: <message>` as `terminationReason` and no `endReason`. `parseEndReason` answers null, so the live view shows no reason for the crash. The daemon sends `crashed` for the same end.
- **Should be:** a reason of the list, with the message as its detail.
- **Sure:** yes. A test of the forwarder expects the missing reason, and no Decision confirms it.

## An external runtime writes statuses that no rule for ended processes knows

- **Where:** `apps/api/src/modules/delivery/delivery.repository.ts:3741` (`updateExternalRuntime`).
- **What is wrong:** it stores `completed`, `failed` or `canceled` as the status of the runtime. `RUNTIME_STATUSES` holds none of them, and the rule in `agent-session.repository.ts` (`terminalBinding`) looks for `exited`, `startup_failed`, `cancelled` and `lost`. A session whose external runtime ended stays open until the rule for an hour of silence ends it.
- **Should be:** the statuses of the list, and a check constraint on the column.
- **Sure:** of the values, yes. Not confirmed that no other caller ends such a session sooner. A session with an external runtime that reports `completed` and nothing else would settle it.

## Two lists of unresolved to-dos disagree about skipped ones

- **Where:** `apps/api/src/modules/delivery/delivery.completion.ts:296` and `:451`.
- **What is wrong:** the check that refuses to complete a Run counts a skipped to-do as open. The list of requirements that a person reads does not. A Run can show every requirement as met and still be refused.
- **Should be:** one rule for both.
- **Sure:** yes. It was so for sessions that failed; with this phase it also shows for completed ones.

## The note for the next worker lists the to-dos of the whole Issue

- **Where:** `apps/api/src/modules/plans/plan-phases.checkpoint.ts:321`.
- **What is wrong:** the note about one ended session reads every to-do of its Issue, also those of other sessions, and counts their finished ones as done by this one.
- **Should be:** the to-dos of the session that ended.
- **Sure:** of the query, yes. Not confirmed whether it is meant that way, because no Decision says so.

## Other parts spell a canceled state in two ways

- **Where:** the status of a runtime, a launch request and its attempts, and a machine command (`cancelled`); the status of a Run, step, to-do and Issue (`canceled`).
- **What is wrong:** the same word has two spellings in one API answer, for example in `GET` of one delegation. Nobody is misled today, but each comparison has to know which part it reads. This is the same fault as PROJ-1563 in parts with a status of their own.
- **Should be:** `canceled` in all of them. The machines send two of the three, so daemon and API have to change together.
- **Sure:** yes.

## Three database tests and three command line tests fail without this change

- **Where:** `live-records.integration.test.ts` ("answers level 1 of the example within its size", 6007 of 6000 bytes), `session-tree.integration.test.ts` ("never keeps a revision when time alone changed the answer"), `work-handoffs.settlement.integration.test.ts:332` (two reports where one is expected). In `cli`: two tests of `knowledge-sync.test.ts` and one of `run-finalize.test.ts`.
- **What is wrong:** the database tests fail once on the plan branch and twice with this change, always the same three, with PostgreSQL 16. The command line tests compare the address of a Git remote with `git@github.com`, which a machine that rewrites such addresses answers in another form.
- **Should be:** the plan asks that no test is left that fails on `main`.
- **Sure:** that they fail, yes. The causes of the database tests are not confirmed. A run with PostgreSQL 18, which the checks on GitHub use, would show whether the version matters.
