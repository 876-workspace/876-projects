# Reports and secrets of workers

Issues: PROJ-1553, PROJ-1574, PROJ-1577, PROJ-1580, PROJ-1579, PROJ-1578, PROJ-1581, PROJ-1602, PROJ-1584, PROJ-1613. Report: `reports/06-reports-and-secrets-of-workers.md`.

## Objective

No key leaves a machine, no filed report is overlooked, and a fault in the link to Rex can be seen.

## Scope

- `sdk/src`: one module for the patterns, used by `agent-activity.ts`
- `cli/src/daemon`: `redact.ts`, `api.ts` (`reports`), `report-fallback.ts`, `worker-file-report.ts`, `engine.ts`, `launch/exit.ts`
- `cli/src/runtimes`: `rex-client.ts`, `rex-forwarder.ts`
- the service of the API that stores reports

## Faults to repair

| Issue | Fault | Where | What is wrong | Wanted |
| --- | --- | --- | --- | --- |
| PROJ-1553 | Keys of several providers left in the reports of workers | `cli/src/daemon/redact.ts:22`; `sdk/src/agent-activity.ts:43` | Two lists that differ. The first misses Google, AWS, xAI, npm and Slack keys and passwords in addresses. | One list, used by both. |
| PROJ-1574 | Unreadable reports counted as no report | `cli/src/daemon/api.ts:702`, used by `rex-forwarder.ts`, `report-fallback.ts:30` and `engine.ts` | `reports()` answers null for a failed request, and the callers read null as none. | Not readable is kept apart from none, and the end is decided later. |
| PROJ-1577 | Report file of a fast worker ignored | `cli/src/daemon/worker-file-report.ts:49`; test `engine.test.ts:828` | The time of the file is compared with the clock of the program. The two can differ by some milliseconds. | A report of this worker is taken. |
| PROJ-1580 | Replacement worker sent to a report that does not exist | `cli/src/daemon/launch/exit.ts:373` and `:444` | `handleRexExit` files such a report only for a lost worker. | The report exists, or the note does not name it. |
| PROJ-1579 | Rex shown as unhealthy every ten minutes | `cli/src/runtimes/rex-forwarder.ts`, end of the loop in `run` | Each end of the stream counts as a fault. | A planned renewal keeps the health and connects at once. |
| PROJ-1578 | Faults while handling an event of Rex not logged | `cli/src/runtimes/rex-forwarder.ts:1410` | The comment expects a block that closed early. A full disk lands there too. | Anything else than a missing block is logged. |
| PROJ-1581 | Connection left open after a refused handshake | `cli/src/runtimes/rex-client.ts`, `WebSocketConnection.open` | The call fails and the socket is not destroyed. An IPv6 address is refused only after the ticket was sent. | The connection is closed, and an address that is not supported is refused first. |
| PROJ-1602 | Messages from Rex without a limit on their total size | `cli/src/runtimes/rex-client.ts:357` and `:461` | Each part is limited to 64 MiB, and the sum of the parts is not. A control text that never ends is also kept without a limit. | The connection ends with an error when the whole message passes the limit. |
| PROJ-1584 | Repeated check in the Rex forwarder | `cli/src/runtimes/rex-forwarder.ts:511` and `:524` | The second copy can find nothing that the first left. | One check. |
| PROJ-1613 | End of one very long output line missing from the reason | `cli/src/runtimes/rex-client.ts:675`; `cli/src/daemon/recovery-report.ts:102`; `sdk/src/agent-end-reason.ts:79` | The last 300 characters are kept, and the API and the notice then show only the first 119 to 139 of them. A rest that begins with a brace is skipped as broken JSON. | The reason ends with the last sentence. |

Confirm each one in the code first. Where an entry is not true any more, write that in the report and change nothing for it.

## Current code

- `redactSecrets` removes named values that it is given, private keys, cookies, `Bearer`, `name=value` and a few shapes. `SECRET_PATTERNS` of the SDK knows more shapes and removes each run of 40 characters. That last rule would also remove commit ids and paths, so it cannot simply be used for reports.
- `reports(executionId)` is `(await http.reports(...)).data?.data ?? null`, so a failed request and an empty list look alike to `workerReport`.
- `worker-file-report.ts` compares `mtimeMs` with `startedAt`, which comes from `Date.now()`.

## Target design

1. One list of shapes in the SDK: OpenAI and Anthropic, xAI, Google, AWS (also temporary keys), GitHub, Slack, npm, Stripe, Supabase, 876's own, JWT, private keys, and a user and password in any address. Look up the present form of each at its maker. Both functions use it. The rule for 40 characters stays with short labels only.
2. Redaction keeps the text readable: the name before a value stays, and commit ids, paths, links without a password and Issue keys stay untouched.
3. The API applies the same function to the text of a report, a handoff and an end before it stores them. A report is then safe whatever tool sent it.
4. `reports()` tells three cases apart: a list, none, and not readable. A worker whose reports cannot be read is not recorded as failed or never started; the end is decided when they can be read, within the time the daemon already allows for a late report, and then recorded as ended with the reports unknown.
5. Report file: confirm the cause first by logging both times in the failing test. Then take a file that did not exist, or had another inode or size, when the worker started. A time alone does not decide.
6. The note for a replacement names a recovery report only if one was filed. File one also for a used-up quota and a missing sign-in, when the worker had done work.
7. Rex: a planned renewal of the event stream keeps the health and connects at once. A fault while an event is handled is logged, once for each kind in a minute, unless the block is gone. A failed handshake destroys its socket, and its headers are limited to 16 KB. An address that is not supported is refused before any connection. The sum of the parts of one message, and a control text without an end, have the limit of 64 MiB too. The second copy of the restored shell check goes.
8. For one very long line, the part that is kept fits the limit of the stored reason, so that the last sentence is the one that is shown. A rest that begins with a brace is shown as text.

## Tests to write

| Case | Expected |
| --- | --- |
| A made-up key of each kind, alone, in a sentence, in JSON and in an address | Gone in the command line and in the API |
| A commit id, a path, an Issue key and a link | Unchanged |
| The API fails while a worker with a report ends | Not recorded as failed, no second worker starts |
| A report written in the same millisecond as the start | Taken |
| An old report file of an earlier worker | Not taken |
| The quota runs out after work was done | A recovery report exists, and the note names it |
| The event stream is renewed | Health unchanged |
| A handshake with status 403 | No open socket |

## Constraints

Rex is not on your machine. Use the stand-in on a Unix socket that `rex-client.test.ts` has.

## Acceptance criteria

- [ ] There is one list of patterns in the repository.
- [ ] `engine.test.ts` passes ten times in a row.
- [ ] Test keys are made up and built from parts, so that no scanner takes them for real ones.
- [ ] Each fault of the table is repaired, or the report says why not.

## Verification

The tests of `sdk`, `cli/src/daemon`, `cli/src/runtimes` and the changed tests of `apps/api`, a database test for a stored report, and the typecheck of `sdk`, `cli` and `apps/api`.
