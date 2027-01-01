# Findings of Phase 6

Defects and gaps seen while reading code for this phase. None of them is repaired here.

## Urgent

### 1. Secrets that were stored before this change stay where they are

- Where: the tables behind `apps/api/src/modules/delivery/delivery.report-repository.ts:111` (reports), `delivery.execution-service.ts` (notes) and the same texts in exports and indexes.
- What is wrong: new text is cleaned before it is stored. Reports, notes and summaries of earlier workers keep what they held, and the old list missed keys of Google, AWS, xAI, npm and Slack and passwords in addresses. Everyone who may read a report can read them.
- Should be: run `hasSecretShape` over the stored texts, rewrite what it finds, and replace each key that was found at its maker.
- Only read. Sure that nothing cleans old rows. Not confirmed that a real key is stored: that needs a query on the live database.

### 2. Other free text of agents is stored as it was sent

- Where: `apps/api/src/modules/agent-sessions/agent-session.service.ts:305` (`sessionNote: input.note`), and the notes of phases, comments and Decisions.
- What is wrong: the phase asks for reports, handoffs and ends. A worker that puts a key in a session note or a comment still stores it.
- Should be: the same function for each text that an agent writes.
- Only read. Sure for the session note. Not confirmed for comments and Decisions: each write path would have to be followed.

## Wrong result

### 3. A worker with a final report is recorded as failed when its link is lost

- Where: `apps/api/src/modules/agent-sessions/agent-session.repository.ts:813` to `:830`.
- What is wrong: `hasFinalOrRecovery` keeps only `reportResult`. `status` and `sessionOutcome` become `failed` also when the last final report says completed. The person who reads the run sees a failed worker beside a completed report.
- Should be: take the outcome from the final report when there is one.
- Only read. Fairly sure; the caller may already leave such rows out, which I did not see.

### 4. A terminal event is lost when no sign-in is there at that moment

- Where: `cli/src/daemon/index.ts:675` (`onTerminal`) and `:852` (`onManagedExit`).
- What is wrong: both do their work only when `delegationApi()` gives an answer. Without one, the credentials of the worker are not settled, no recovery report is filed and no replacement starts, and nothing tries again. Nobody is told.
- Should be: keep the event and try again, or at least log it.
- Only read. Sure about the two callers; not confirmed whether a later clean-up revokes the credentials.

### 5. A report file is not picked up from workers of a recipe launch in Rex

- Where: `cli/src/daemon/launch-recipe.ts` and `cli/src/daemon/launch/launch-record.ts` never name a report path; `cli/src/daemon/delegations.ts:1085` is the only place that hands one to Rex.
- What is wrong: a worker that writes its report file and ends without filing it counts as a worker without a report.
- Should be: record the path, and the state of the file before the start, in both launch ways.
- Only read. Fairly sure.

### 6. Three database tests fail on the base as well

Run with PostgreSQL 16 on the commit this branch started from (`d3a7a79a`) and on this branch, with the same three failures:

- `apps/api/src/modules/work-handoffs/__tests__/work-handoffs.settlement.integration.test.ts:332`: an item that was finished by its Issue and then finished late by its agent has two reports, and the test wants one. Either the finish of the Issue now leaves a report of its own, or one is written twice. Not confirmed which; the two rows have to be compared.
- `apps/api/src/modules/agent-sessions/__tests__/session-tree.integration.test.ts:258`: the same revision of a session gives two answers, one with and one without `activity`, when only time has passed. A client that keeps the answer by its revision shows an old activity.
- `apps/api/src/modules/agent-sessions/__tests__/live-records.integration.test.ts:411`: the answer has 6007 characters and the limit is 6000.

## Weak spots

### 7. Messages of Rex wait without a limit on their number

- Where: `cli/src/runtimes/rex-client.ts:176` and `:391`.
- What is wrong: each message has a limit now, but the queue of messages that nobody has read yet has none, so a slow reader lets the memory grow. Received data is also joined again for each piece that arrives, which is slow for a very large message. A close from the other side does not close the socket, and unknown kinds of messages are dropped without a word.
- Should be: a limit on the queue, one join per message, and an answer to a close.
- Only read. Sure.

### 8. A stored transcript does not show which rules cleaned it

- Where: `mcp/src/capture/transcript-redactor.ts:3` and `apps/api/src/modules/agent-capture/agent-capture.service.ts:25`, both `REDACTION_RULES_VERSION = 'v1'`.
- What is wrong: the version is written twice by hand and did not move with the rules, neither now nor earlier. After this phase, transcripts cleaned by the old and by the new rules both say `v1`.
- Should be: one value that belongs to the list in the SDK.
- Only read. Sure. Left alone because the API may refuse another value from a newer tool.

### 9. Several ends are shown as a crash

- Where: `cli/src/daemon/exit-reasons.ts:48` and `:50`.
- What is wrong: the default is `crash`, so a failed start, a reached time limit and a worker without work all read as a crash.
- Should be: a name for each.
- Only read. Sure.

### 10. ESLint reports three errors

- Where: `cli/src/daemon/index.ts:266`, `:267` and `:642`, all `prefer-const`.
- Ran it. They were there before this phase.

### 11. A test of the engine depends on time

- Where: `cli/src/daemon/engine.test.ts:2405`, "stops surviving descendants on cancel".
- What is wrong: it pauses 60 ms and then expects the worker to be there still, which ends 200 ms after the cancel. On a busy machine the check can come too late. It failed once in ten runs while two copies of the file ran side by side.
- Should be: wait for the event, not for the clock.
- Ran it. Not confirmed that time is the cause: it passed 10 of 10 alone under load, and the message of the failed run was not kept.
