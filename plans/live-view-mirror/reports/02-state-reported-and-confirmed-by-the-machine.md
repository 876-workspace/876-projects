# Report: State reported and confirmed by the machine

## Read first

1. **Release order.** No call of a session writes the heartbeat of a process any more (`touch` and `refreshObservedRuntimeHeartbeat`, which is deleted). Until Phase 3 sends reports, only the daemon's runtime updates do. A process that the daemon does not run reads as not heard after `AGENT_PROCESS_STALE_MS`. Release Phase 2 with Phase 3, or check first which chats depend on those calls.
2. **Phase 3 must send `activity` every time, as a line or `null`.** An absent `activity` confirms nothing, so that an old line of a hook is never confirmed by accident. A session whose reports omit it will read as out of date in Phase 6.
3. **Keys by position can move a record to another entry.** Matching is by `nativeKey` first, as the Brief says. Where the key is the position (Brief: "else its position as text"), removing entry 1 gives its record, start time and worker link to entry 2. Phases 3 and 5 should use a real id wherever the tool has one, or this rule needs a change.

No security fault, wrong money or lost data found in the new code.

876 Projects was not usable: `projects_context` timed out twice (12 s) and `projects_read` answered unavailable. The Brief was read from the plan folder.

## Summary

`POST /delivery/machines/:machineId/session-states` takes up to 100 sessions with the machine key only, and answers `confirmed`, `todos-needed` or `refused` for each. The server stores when the list and the activity were last confirmed. Several to-dos can be in progress, entries are matched by the tool's id, a list of the tool wins over a list by hand, and a refused call no longer counts as activity.

20 equal sessions: **5 statements, 26 ms** (100: 5 statements, 45 ms), on a local PostgreSQL. The 5 are the tenant, the Delivery module check, the machine key, one read and one write.

## Cause

As the Brief says. One more: `createTask` of `run-tasks` set every other entry in progress back to pending, so a change in `replaceTasks` alone did not keep two.

## Changes

- Migration `20270102130000_session_state`: `todo_source` (with a check), `todos_fingerprint`, `todos_confirmed_at`, `activity_confirmed_at`, `state_unreadable`, `native_key` with a partial unique index.
- SDK: `machineSessionStatesSchema` and its answer in `machines.ts`, `machines.sessionStates`, `AgentSession.todosIgnored`. `session-states.ts` is unchanged.
- New `session-state.service.ts` and `.repository.ts`. Route, controller and `machineSessionStates` in `delivery`.
- `replaceTasks` and the new `replaceToolTasks`. A new session stores each status as sent too.
- `agentSessionActivity` registers on `finish` and records only below status 400, through `keepAlive`.
- `liveActivity` takes `confirmedAt`. The live record names the entry in progress started last.
- Changeset `machine-session-states.md`.
- Tests: new `session-states.integration.test.ts` (13). Changed to the new rules: activity, service, repository, mapper, live record, polling and tree tests (one start is 14 statements, not 15). Deleted `http/__tests__/scoped-auth.test.ts`, which only proved that the request waited for the activity write.

Files outside the Brief's list: `run-tasks/run-task.repository.ts`, `application.ts` (6 MB body for the new route), `live-record.mapper.ts`, `live-record.repository.ts`, `agent-session.tree-repository.ts`, `sdk/src/machines.ts`, `.changeset/`.

## Own decisions

- `process: 'running'` refreshes the binding of this machine only, not one of authority `projects`. `exited` writes nothing; the daemon's runtime update reports the exit with its code.
- A session whose process runs on this machine is not `session-ended` only because its Run closed. A session list can add entries in that case (`sessionList` in `createTask`). This also holds for a list by hand, which answered `agent-sessions/ended` before.
- An entry with a key matches by title only a stored entry without a key.
- A finished list is one where every entry is done or skipped.
- A list that fails to store for another reason answers `todos-needed`, so the machine sends it again.
- A request with two equal session ids, or two equal keys in one list, is invalid.
- `lastServerActivityAt` moves when the list is replaced or the line, model or effort changes, not on a confirmation.
- `folder` and `branch` are accepted and not stored: the Brief names no column for them.
- The confirmation columns are read for the activity line and are not in the live record.

## Acceptance criteria

| Criterion | Result |
| --- | --- |
| Each row of the handling table has a PostgreSQL test | Met |
| Statements and time for 20 equal sessions | Above |
| `git grep "agentSessionActivity("` shows no call before an access check | **Met in effect, not by the text of grep.** Four calls remain in `internal-auth.ts`, `scoped-auth.ts` (2) and `session-auth.ts`. Each follows its middleware's own check, and comes before the Project check of the route. Nothing is written until the answer is below 400. |

## Checks

All through `eight76 heavy`, except the two `pnpm check:*`.

| Command | Result |
| --- | --- |
| `pnpm --filter @876/projects run typecheck`, then `run test` | Passed; 2295 tests passed |
| `tsc --noEmit` in `apps/api` (`--max-old-space-size=8192`) | Passed. With the default heap it ran out of memory. |
| `pnpm --filter "*mcp*" run typecheck` | Passed |
| `vitest run` for `agent-sessions`, `delivery`, `run-tasks`, `http` | 2105 passed, 370 skipped |
| The same for `agent-sessions`, after the last test edit | 334 passed, 87 skipped |
| Delivery database suite, all files | 7 failed, 570 passed |
| `session-polling`, `session-tree`, `delivery.reports` again | 43 passed, 1 failed |
| `session-states` and `session-polling` at the end | 31 passed |
| `pnpm check:database` | ok, 199 known violations in the baseline |
| `pnpm check:architecture` | Passed |
| `eslint` on changed files | 0 errors, 10 warnings on unused names in lines I did not change |
| New tests on the old source | All 12 integration tests then written fail, and the 6 new or changed unit tests fail |

The 7 failures of the full suite: four are the ones known on `main` (PROJ-1828: two of `module-state.migration`, "never keeps a revision", "keeps a finished item finished"). Two asserted the old behaviour and were updated (binding heartbeat, statement count). "backfills reports idempotently" timed out at 30 s and passed alone.

The 13th integration test (odd titles) was added after the run on the old source; that route does not exist there.

`pnpm test:api:delivery-db` was not run as written. The same files ran on a cluster made for this phase (port 55599, database `delivery_test2`) through a temporary config. Both are removed.

## Not run

Typecheck and tests of the web app and the CLI, the migration on a copy of live rows, the route and the `finish` hook on a Worker, `docs.check` and documentation pages.

## Known limitations

- The session view (`currentTask`) still names the first entry in progress; only the live record names the newest.
- The change feed does not read `activity_confirmed_at`. A line of a sub-agent that returns after a gap shows at the next full read.
- The worst list of 100 sessions with 200 long titles is over 6 MB. The machine should split such a request.
- The body is parsed and validated before the machine key is checked, as for the heartbeat.

## Defects noticed

| Where | What is wrong, and what should happen | Who notices | How known |
| --- | --- | --- | --- |
| `run-tasks/run-task.repository.ts`, `clearOtherActiveTasks` and its callers | A change of one task through the Run tasks API still sets the session's other entries in progress back to pending. It should keep what the session reported. | An agent or person who edits a to-do of a session with two in progress | Read, medium. Not confirmed that any client does this; a call against such a session would settle it. |
| `delivery.reports.integration.test.ts:169` | Exceeds its 30 s limit inside the full suite. | Whoever runs the suite on a small machine | Ran once, cause not diagnosed |

## Changes at the review

The server trusted a stored fingerprint, and six other writers change to-dos without touching it, for example the end of a Run whose session still works. Two triggers on `projects_run_tasks` now clear the fingerprint of the session on any change that a list would show. The machine then sends its list again. A new database test covers a change, a new title and a removal.

Full database suite after that, on a cluster made for it: 575 passed, 4 failed, the ones of PROJ-1828.
