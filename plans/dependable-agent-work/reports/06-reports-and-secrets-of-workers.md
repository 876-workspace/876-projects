# Report of Phase 6: reports and secrets of workers

Issues: PROJ-1553, PROJ-1574, PROJ-1577, PROJ-1580, PROJ-1579, PROJ-1578, PROJ-1581, PROJ-1602, PROJ-1584, PROJ-1613. Pull request: #703.

## Summary

All ten faults of the Brief were confirmed in the code and are repaired. The repository now has one list of what a secret looks like. The machine uses it before a text leaves, and Projects uses it again before it stores a report, a handoff or an end.

## Causes

| Issue | Confirmed cause | Repair |
| --- | --- | --- |
| PROJ-1553 | There were eight lists, not two: also for account errors, Docs, formal Issues, reviews and transcripts | `sdk/src/secret-shapes.ts`, used by all of them |
| PROJ-1574 | `reports()` answers null for a failed request and its callers read that as none | `readWorkerReport` tells filed, none and unreadable apart. The end waits up to 30 seconds, then is recorded as ended with the reports unknown |
| PROJ-1577 | The clock of files runs behind the clock of the program, up to 4.7 ms when measured | The inode, size and content hash of the file before the start decide, not its time |
| PROJ-1580 | The Rex path filed a recovery report only for a lost worker, and the note named one always | One is filed for a used-up quota and a missing sign-in too, after the launch window of 15 seconds. The note names it only when it was filed |
| PROJ-1579 | Each end of the event stream counted as a fault | A planned renewal keeps the health and connects at once |
| PROJ-1578 | Every fault of an event was taken for a block that had closed | It is logged once for each kind in a minute, unless the block is gone |
| PROJ-1581 | The socket stayed open after a refusal, and IPv6 was refused after the ticket was sent | The socket is destroyed, headers stop at 16 KB, and IPv6 is refused before any connection |
| PROJ-1602 | Only each part had a limit | The sum of the parts, and a control text without an end, stop at 64 MiB |
| PROJ-1584 | The second check could find nothing | Removed |
| PROJ-1613 | The part that was kept was longer than the part that is stored | A long line is cut from its start at a full word, so the last sentence stays. A rest that begins with a brace is shown |

## Own decisions

- **One list for all eight.** The Brief names two users. The acceptance criterion asks for one list in the repository, so the other six use it as well. The checks of Docs, formal Issues and reviews therefore refuse more kinds of keys than before.
- **The marker** in a transcript is `[redacted]`, as everywhere else.
- **Content hash** beside the inode and size, because a worker can write a file of the same length into the same file.
- **Reports that stay unreadable:** the machine sends `exited` with the sentence "Its reports could not be read" as the reason, files no failure, starts no second worker and ends no session. Projects ends the session by its own rule for a worker without a process.
- **No end detail without an end reason.** Projects drops such a detail today and refuses it after Phase 2. The text goes into the reason instead.
- **A login of a test database** in an address is removed as well, because nothing in the text tells it from a real one.

## Files outside the Scope

`cli/src/daemon`: `accounts.ts`, `classify.ts`, `delegations.ts`, `end-face.ts`, `index.ts`, `notices.ts`, `recovery-report.ts`, `request-exit-class.ts`, `state.ts`. `sdk/src/types/formal-issue.ts`. `mcp/src`: `docs-collectors.ts`, `capture/transcript-redactor.ts`. `apps/api/src/modules`: `docs/docs.content-contracts.ts`, `reviews/reviews.secrets.ts`. Each is either a user of an old list or carries the "reports unknown" end.

## Where the forms of the keys come from

Looked up on 2027-01-01: GitHub's notice on the new installation tokens (October 2026), Slack's page on token types, Supabase's page on API keys, Stripe's page on keys, the AWS STS reference for key ids, and npm's note on its token format. Google's developer forum shows both the older keys with `AIza` and the newer ones with `AQ.`. For OpenAI, Anthropic and xAI I read no page of the maker that fixes the whole form, so the list goes by the known beginnings `sk-` and `xai-` and leaves the rest open.

## Checks

| Check | Result |
| --- | --- |
| `sdk` | 2241 passed |
| `cli/src/daemon` and `cli/src/runtimes` | 1882 passed, 1 skipped |
| `mcp` | 1212 passed, 3 expected to fail |
| `apps/api/src/modules` without a database | 6770 passed, 874 skipped because they need a database |
| Stored reports, with PostgreSQL 16 | 16 passed, among them the new one that stores a key of each kind |
| Wider database run (reports, finalization, delegations, sessions, handoffs) | 279 passed, 3 failed. The same 3 fail on the commit this branch started from, see finding 6 |
| `engine.test.ts` ten times in a row | 78 of 78 passed each time, run one after another. Two copies side by side on the same machine gave one failure in ten, see finding 11 |
| New tests against the old command line | 23 of 252 fail, as they should |
| Typecheck of `sdk`, `cli`, `mcp`, `apps/api` | No errors |
| ESLint on the changed files | 3 errors, all there before, see finding 10 |
| GitHub's own checks on `acee1907` (verify, metadata, attribution) | All three pass |
| Trial merge with Phases 1, 2 and 4 | One conflict of this branch, in `rex-forwarder.test.ts` with Phase 2. With this branch's side kept, the typecheck of `cli` is clean and 239 tests of the Rex link, the engine and the delegations pass |

Before the change, 2 tests of the engine failed in the first run of `cli` (PROJ-1577).

## Not run

- A real Rex, which is not on this machine. Its stand-in on a Unix socket was used.
- The web app in a browser, and its tests outside Docs. Nothing in it was changed; GitHub ran its typecheck and its Docs tests.
- The new tests of `sdk` and of the database against the old code.

## Merging

In `cli/src/runtimes/rex-forwarder.test.ts` keep the side of this branch. The test that Phase 2 edits there, "hands over no output while the reports of a worker cannot be read", was replaced by three others, and its new expectation is in "explains a failed worker by the message of its tool after a minute".

## Known limitations

- A key without a known beginning and without a name before it, like the secret half of an AWS key, cannot be told from other text and stays.
- Texts that were stored earlier are not cleaned, see finding 1.
- A tool that sends the same report again, with a `sourceRef` whose stored text still holds a key from before, gets a conflict, because the two texts now differ.
