# Cheap agent session read report

Issue: PROJ-1213

## Summary

A single session read costs 78% to 82% less processor time in a Run of 15 sessions, and its cost no longer depends on the size of the Run. It takes 7 database statements for an orchestrator and 12 for a worker, where it took 46 and 56. `view=status` answers the state alone from one statement of its own, and both views answer `304` for a known revision. A session update costs 74% to 77% less.

Runtime events cost 44% less for a request with 5 events and 73% less with 25. Runtime updates cost 50% less and machine heartbeats 20% to 27% less. Runtime updates, machine heartbeats and small event requests miss the 70% goal on the local measurement: what is left is mostly the tenant, the credential and the project lookup that every request makes, at 2 to 3 ms for each statement. See Known limitations.

Answers are the same as before for callers that read the whole session. No migration. Not deployed.

## Before and after for each route

Local PostgreSQL 16, one Run of 15 sessions with 200 runtime events and 200 items each. Requests go through HTTP and the full application, 20 for each row on one machine, and each statement outside a transaction opens its own connection, as on Workers. Statements are counted by `apps/api/src/db/query-count.ts` and include `BEGIN` and `COMMIT`. Processor time is that of the whole process divided by the requests. `/health` costs 1.4 ms.

| Request                                                | Statements before | Statements after | Processor ms before | Processor ms after | Less |
| ------------------------------------------------------ | ----------------- | ---------------- | ------------------- | ------------------ | ---- |
| `GET` session, orchestrator                            | 46                | 7                | 162                 | 29                 | 82%  |
| `GET` session, worker                                  | 56                | 12               | 154                 | 34                 | 78%  |
| `GET` session, alone in its Run                        | 46                | 7                | 49                  | 20                 | 59%  |
| `GET` session, worker, `If-None-Match` unchanged       | 56                | 13               | 154                 | 25                 | 84%  |
| `GET ?view=status`, worker (before: the whole session) | 56                | 8                | 147                 | 22                 | 85%  |
| `GET ?view=status`, `If-None-Match` unchanged          | 56                | 8                | 147                 | 22                 | 85%  |
| `POST` session update, nothing new                     | 72                | 17               | 158                 | 36                 | 77%  |
| `POST` session update, new note                        | 72                | 33               | 188                 | 49                 | 74%  |
| `POST /runtime/events`, 5 tool events                  | 62                | 19               | 65                  | 36                 | 44%  |
| `POST /runtime/events`, 25 tool events                 | 242               | 19               | 165                 | 44                 | 73%  |
| `POST` machine heartbeat, reports unchanged            | 20                | 11               | 30                  | 24                 | 20%  |
| `POST` machine heartbeat, processes changed            | 20                | 11               | 30                  | 22                 | 27%  |
| `POST` runtime update, heartbeat                       | 31                | 8                | 46                  | 23                 | 50%  |

The numbers before match production closely for the session read (149 ms there, 154 ms here), so its share should carry over. Production machine rows hold much larger reports than the test rows, so the heartbeat should gain more there. That is an inference, not a measurement.

### Where the time went

- **Session read, 154 to 162 ms:** queries and the mapping of their rows. The same read in a Run of one session took 49 ms, so about 70% went to loading and mapping the other 14 sessions with their reports, events and items. Authorization added 10 statements for a worker. Serialization is a small part: an answer of 81 KB and one of 5 KB cost about the same. Zod checks only what a request sends, never the answer; it was not timed by itself.
- **Session update:** the same whole-Run load to build the answer, plus locks on the Issue, the Run and all its executions.
- **Runtime events:** one insert, one projection update and one counter update for each event, and five reads of the same observer row.
- **Machine heartbeat and runtime update:** the number of statements. A plain process heartbeat locked the Issue, the Run and every execution to move one timestamp.

## Changes

- **Full read.** `retrieve()` uses `sessionById()`. `mapped()`, `loadRuntimeInputs()` and the repository's `listRun()` are deleted. The old whole-Run read lives on as a test oracle in `__tests__/whole-run-read.ts`, and the new answer equals it for every session of a small Run and for a sample of a Run of 300.
- **Status view.** `GET /delivery/agent-sessions/:id?view=status` returns identity, parent, state, process status, end reason, stage, current task, last activity, the quota wait and a revision. Each field holds what the whole session holds under the same name, which a test compares for every session. One statement, no Run tree.
- **Conditional read.** Both views send an `ETag`. The status revision digests the answer. The revision of the whole session digests the rows it is built from: with `If-None-Match`, PostgreSQL computes the digest and sends only that. Time can change `state` and `progressStatus` with no write, so both are part of the revision.
- **Updates.** An update that repeats what is stored takes no lock on the Run and writes only the clocks that decide idle, stalled, no progress and lost, and when the activity was last seen. Tasks that did not change are not rewritten.
- **Process heartbeats.** A runtime update that carries only `heartbeat` is one statement (`recordProcessHeartbeat`). It locks the execution, moves the heartbeat and renews an open dispatch lease. Any state it cannot judge falls through to the full path.
- **Machine heartbeats.** Reads only the reports the body repeats, writes only reports that differ, and always moves the machine's clock. One read decides whether the two sweeps for closed Runs and lost sessions could end anything, and they run only then. The answer (claims version, repositories, warm threads, commands) is one statement instead of six.
- **Runtime events.** One write each for the events of a request, their items, their model calls, the observer's counters, the projection and the activity clock. A tool that starts and ends in one request is written once, closed.
- **Authorization.** Decisions are unchanged; they read less. A worker token is checked with its execution and Run in one statement instead of five. The check for a session route reads two columns instead of the whole session. The delivery module is taken from the module list the route guard already reads.
- **SDK.** `agentSessions.retrieveStatus(organizationId, id, { known })` and the type `AgentSessionStatus`. With `known`, a `304` returns the known status.

## Seed branch `wip/session-reads-api`

| Part                                                                                                               | Result                                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `view=status` with a revision that digests the answer, `ETag` on it, SDK `retrieveStatus` and `AgentSessionStatus` | Kept the idea. The read is now one statement, and the SDK can send what it knows and take a `304`                           |
| `ETag` on the whole session                                                                                        | Added: the seed had none                                                                                                    |
| `agent-session.runtime.repository.ts` and its test                                                                 | Dropped: `sessionDetails()` from #571 already does this                                                                     |
| Batched ingest, projection fold, counters, memoized credential                                                     | Kept and extended to items and model calls                                                                                  |
| Heartbeat writes only changed reports                                                                              | Kept. Dropped the rule that skipped any repeat within 10 seconds, because it delayed the clock that lost detection reads    |
| Update skipped within 10 seconds when nothing changed                                                              | Changed: the clocks always move                                                                                             |
| `findMachineById` replaced in `listMachineCommands`                                                                | Kept as `machineExists`                                                                                                     |
| `usage-history` changes                                                                                            | Dropped: `main` holds the version from #571                                                                                 |
| `src/__measure__/`                                                                                                 | Dropped: it needs a client script that is not in the repository. The harness used here started from it and is not committed |
| `plans/projects-api-compute/*`, formatting-only changes                                                            | Dropped                                                                                                                     |

## Changed files

- `apps/api/src/db/json-sections.ts`
- `apps/api/src/modules/agent-sessions/`: controller, mapper, repository, routes, schemas, service, tree repository, and `__tests__/session-polling.integration.test.ts` and `__tests__/whole-run-read.ts` (new)
- `apps/api/src/modules/delivery/`: access, commands service, delegation service, execution service, execution sweep, machine repository, machine service, repository, run evidence, runtime service, worker authorization
- `apps/api/src/modules/runtime/`: binding service, ingest service, observer credential check, observer service, projection service, repository
- `apps/api/src/modules/issue-claims/issue-claim.pathcheck.ts`, `apps/api/src/modules/module-state/index.ts`
- `apps/api/src/scripts/runtime-repository-smoke.ts`, `apps/api/vitest.delivery-db.config.ts`
- `sdk/src/request.ts`, `sdk/src/resources/agent-sessions.ts`, `sdk/src/types/agent-sessions.ts`
- `.changeset/cheap-agent-session-read.md`
- Tests beside each of these

## Verification

Run in `apps/api` unless the row says otherwise.

| Check                                                                                                            | Result                                                                                                                                |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `npx vitest run src/modules/agent-sessions src/modules/delivery src/modules/runtime src/db`                      | 2,036 passed, 201 skipped (they need a database)                                                                                      |
| `npx vitest run` (all unit tests)                                                                                | 7,664 passed, 84 failed. The same 84 fail on `perf/session-reads-finish` without this change                                          |
| Database tests of this change: `npx vitest run --config vitest.delivery-db.config.ts src/modules/agent-sessions` | 28 passed                                                                                                                             |
| All database tests: `npx vitest run --config vitest.delivery-db.config.ts`                                       | 366 passed, 18 failed in 7 files outside this change's own tests. The same 18 fail on `perf/session-reads-finish` without this change |
| `NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit`                                                        | Exit 0                                                                                                                                |
| `eslint` on changed files                                                                                        | No new problems. 15 errors remain in `issue-claim.pathcheck.test.ts` from before                                                      |
| `sdk`: `npx vitest run src/resources/agent-sessions.test.ts src/client.test.ts`                                  | 32 passed                                                                                                                             |
| `sdk`: `pnpm build`                                                                                              | Exit 0                                                                                                                                |
| `sdk`: `npx tsc --noEmit`                                                                                        | Exit 0                                                                                                                                |
| `src/scripts/runtime-repository-smoke.ts` on a throwaway PostgreSQL                                              | Passed. 100 tool events in one request: 822 statements and 502 writes before, 23 and 7 after                                          |
| A run against the live API                                                                                       | Not run                                                                                                                               |

What the tests cover: equality with the old read for a small Run and a Run of 300; status fields against the whole session; `304`, and `200` after a change; another organization; a worker without access and one with; statement counts that do not grow with the Run; two updates at once; heartbeats that change nothing but still count as alive; a lost process that a heartbeat does not revive.

## Deviations

- The Brief says to merge `origin/wip/session-reads-api`. It was merged and resolved locally, but this branch has no merge commit, because the seed's history holds only `wip:` commits.
- The status view takes 1 statement of its own. The request also reads the tenant and its modules, which every request does.
- Four unit tests on lost telemetry became one, and a unit test of batched projections was removed with the code it covered. The database tests cover both.

## Known limitations

- **The 70% goal is met for session reads, session updates and large event requests, not for runtime updates, machine heartbeats and small event requests.** Those spend their remaining time on the tenant, the credential, the project and the transaction. Getting under it would need those lookups cached between requests or fewer requests, which is Phase 2.
- An update that changes something still locks the Run, because it can move the Run's stage and tasks. It costs 74% less than before.
- The revision of the whole session also changes when a sibling is renamed or a shared parent changes, which costs one full read and never a wrong `304`.
- A stale `If-None-Match` on the whole session costs two statements more than a read without one.
- A deploy that changes how rows are shown does not change the revision of an unchanged session's whole view until its next write. The status revision does change.
- `lastServerActivityAt` follows the newest event of a batch, so it can be up to 60 seconds later than before, never earlier.

## Follow-up actions

- Measure production for 24 hours after the deploy, as the plan says.
- Consider keeping the tenant and its modules for a few seconds between requests. It is on every route and accounts for 2 statements each time.
