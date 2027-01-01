# Repairs from the reviews

## Summary

The five faults of the Brief are repaired. A key behind a hyphen is found, notices and process details go through the shared list, a notice gives the whole reason, the texts of a session are stored without credentials, and the two routes that named a parent without a check now ask for the rights over it. Two related places found while doing that are repaired as well (PROJ-1681): the session that a Brief attempt moves, and an Execution created directly in a Run.

## Cause

| Issue     | Cause                                                                                                                                                                                      |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| PROJ-1657 | The mark `sk-` counted only when no hyphen or underscore stood in front of it.                                                                                                             |
| PROJ-1658 | A notice without a rendered end text used the raw detail, and the details that a process reports were stored as sent.                                                                      |
| PROJ-1656 | A reason that was no limit and no sign-in was cut at the default of 120 characters, and the notice at 300.                                                                                 |
| PROJ-1629 | The start and the update of a session stored their texts as sent.                                                                                                                          |
| PROJ-1659 | `POST /delivery/delegations` and `POST /delivery/briefs/:briefId/attempts` asked nothing about the parent. `start` and `update` kept the answer from before the lock.                      |
| PROJ-1681 | A Brief attempt moved the session that the request named, and the routes that create an Execution in a Run took the parent that it named, without asking for the rights over that session. |

## Changes

- The shared list finds a key behind a hyphen or underscore when it shows its maker or an unbroken run that no word has.
- A notice about an ended worker and the details of a process go through that list. The notice gives up to 900 characters of any reason.
- The title, note, plan, summary and to-dos that an agent writes in a session go through it too.
- The two routes ask for the rights over the parent with the function that `start` and `update` use. All four read its owner again in the transaction, once the parent is locked.
- When the owner changed, the rights are asked once more. When it changed again, the answer is `projects/database-busy` (503) and the write of that transaction is rolled back. `lastTry` in `agent-session.owner.ts` does this for all three places that write again.
- A Brief attempt asks for the rights over the session that the request names before it attaches, moves or writes to it, also when `start` with a Brief reaches it. A new Execution in a Run, reported outside work included, asks for the rights over its parent. Both read the owner again in the transaction of the write, and so does the write of `start` that retires an unplanned session.

## Own decisions

- **The busy answer** is the existing `projects/database-busy`, which the tools already know, and no new code. Its message names the database, which is not the exact reason here.
- **The same answer for the session itself.** The update and end of a session whose own owner changes twice also answer busy now. Before, that was an unhandled error.
- **An attempt that names no parent** goes under the author of the Brief, as before.
- **A machine that runs a worker of the same Brief** may still start it again.
- **A session that is on the Brief already** is returned without the question when nothing more is written to it.
- **A session in a Project that the caller may not open** reads as one that does not exist.
- **Formatting.** `agent-session.service.ts` is formatted with Prettier. That indents the body of the write in `update` once more: `git diff -w` shows the change itself.

## Verification

Run on 2027-01-01 on the branch at `eb6cfbeee` with the changes of the last round, with PostgreSQL 18 in a cluster of its own.

| Check                                                                             | Result                                           |
| --------------------------------------------------------------------------------- | ------------------------------------------------ |
| `apps/api`, the whole suite without a database                                    | 7,236 passed, 890 skipped (they need a database) |
| `sdk`, the whole suite                                                            | 2,248 passed                                     |
| `pnpm test:delivery-db` in `apps/api`                                             | 513 passed, 4 failed, named below                |
| `delivery.reports.integration.test.ts` alone, after its time-out in the whole run | 16 passed                                        |
| `project-access-matrix` with PostgreSQL                                           | 11 passed                                        |
| Typecheck of `sdk`                                                                | No errors                                        |
| Typecheck of `apps/api`, with `--max-old-space-size=6144`                         | No errors, after one fix                         |
| `agent-session.service` and `agent-session.routes` tests, after that fix          | 181 passed                                       |
| The three tests of the busy answer without the repair                             | All fail                                         |

The four failures of the database run:

- `live-records` (6007 characters, the limit is 6000), `session-tree` (a revision that stays while time changed the answer) and `work-handoffs.settlement` (two rows, the test wants one). The report of Phase 1 names the same three as failing without that phase. They were not run again on the base here.
- `delivery.reports`, the backfill test: over its 30 seconds on a loaded machine. It passes alone.

The first typecheck of `apps/api` ran out of memory at Node's default heap. The second found a return type in `start` that did not allow the busy answer. The fix removes that annotation and changes no behaviour. The whole suites ran before it.

### The two related places (PROJ-1681)

Run on 2027-01-01 on `1cf75d762` with the changes of this repair, on powerhouse, with PostgreSQL 18 in a cluster of its own.

| Check                                                          | Result                                    |
| -------------------------------------------------------------- | ----------------------------------------- |
| `project-access-matrix` with PostgreSQL                        | 13 passed                                 |
| `agent-session.service` and `delivery.delegations-http` tests  | 155 passed                                |
| Typecheck of `apps/api`, with `--max-old-space-size=6144`      | No errors                                 |
| ESLint on the changed files of `apps/api`                      | No errors, 14 warnings about unused names |
| The two new tests of the matrix without the repair             | Both fail                                 |
| The same tests with one part of the repair taken out at a time | The test of that part fails               |

The two tests are `asks who may change a session before a Brief attempt moves it` and `asks who may change a parent before an Execution is created in a Run`. The whole suites above ran before this repair and were not run again.

## Not run

- The database configs other than delivery. Of the knowledge config, only `project-access-matrix` ran.
- Typecheck of `mcp`, the web app and `cli`, and ESLint. The Brief names none of them.
- Two real accounts against a running API.
- The plan branch with phases 2, 5, 10 and 11 is merged in; after that merge the changed tests and the typecheck of `apps/api` were run again.

## Known limitations

- Text that was stored before this change is not cleaned.
- With #705 there is one conflict, in `delivery.notice-service.ts`. Keep the length of 900 characters and the limit of the summary of this branch.
- The record of a session still cuts a reason at 140 characters, except for a limit and a sign-in.
- Seven other files that the earlier commits of this branch changed do not pass `prettier --check`. CI runs no format check.
