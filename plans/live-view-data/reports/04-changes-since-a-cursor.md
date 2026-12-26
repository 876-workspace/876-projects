# Changes since a cursor written

## Summary

The API has `GET /delivery/live/changes`, about level 1 or about one orchestrator. The changed test files and the database tests of the module pass. No typecheck was run, as the launch asked. The access matrix keeps one failure that Phase 3 also had. Nothing is committed.

## Changes

- `live-record.*`: the route, its parameters, `listChanges` and `changedIds`.
- `live/cursor-expired` (410) is in the error catalogue.
- The filters of level 1 are now `chooseOrchestrators`, and its tree is `levelOneTree`. The list and `changes` both use them.
- Health at a moment is `liveHealth` in the mapper, from the same rule as the records.
- The changeset of Phase 3 has one more line.

## Changed files

- `apps/api/src/modules/agent-sessions/live-record.{routes,schemas,controller,service,repository,mapper}.ts`
- `apps/api/src/modules/agent-sessions/live-record.changes.test.ts` (new)
- `apps/api/src/modules/agent-sessions/__tests__/live-records.integration.test.ts`
- `apps/api/src/http/errors.ts`, `__tests__/project-access-matrix.integration.test.ts`
- `.changeset/live-record-requests.md`

## Answer sizes

Measured on one orchestrator of 35 agents out of the example of 6, with 3 agents written, by calling the service as an admin. Characters of JSON data.

| Answer | Records | Characters | Statements |
| --- | --- | --- | --- |
| `changes` about the orchestrator | 4: the orchestrator and 3 agents | 4,049 | 12 |
| `changes` about level 1 | 1 orchestrator | 1,109 | 13 |
| Nothing changed | 0 | 158 | Not counted |

The statements include those of the transaction, not those of the route's guards. The measurement was a temporary test that is not kept.

## Verification

| Check | Result |
| --- | --- |
| `live-record.changes`, `live-record.mapper` and `live-record.routes` tests | 9, 15 and 10 passed |
| `test:delivery-db`: `live-records`, `session-tree`, `session-polling` and `session-takeover`, on a throwaway Postgres 17 | 12, 10, 18 and 2 passed |
| `src/http/__tests__/runs-routes.test.ts` | 1 passed |
| Access matrix, whole file | 5 passed, 2 failed, see below |
| Access matrix, the two loops limited to the live paths | 6 passed, 1 failed (the route coverage check) |
| Prettier on the changed files of `agent-sessions` and the changeset | Passes |
| Typecheck, ESLint, dependency boundaries | Not run |

The two failures of the access matrix are those of Phase 3: 71 mounted GET routes are not covered, none of them a live record path, and a member gets 200 instead of 404 on `milestone-promotions/origin/:projectId`.

`errors.ts` and the access matrix test were not formatted by Prettier before this phase. They were not reformatted.

## Writers that set no time

The search of the writers of the eight tables found these that change a column without any time that `changes` reads. They are outside this phase's files and were not edited.

| Writer | What it writes | Effect |
| --- | --- | --- |
| `bindExecutionRuntime` (`delivery.repository.ts`) | Machine, harness, model and effort of a binding, with no `heartbeat_at` or `runtime_updated_at` | The record is reported only at its next heartbeat or other write |
| Model catalogue reconciliation and backfill (`ai-catalog`) | Model and effort columns of Executions, without `updated_at` | A changed model or effort is not reported |
| `moveLineage` (`agent-session.lineage.ts`) | Parent and depth of an Execution | Not reported, as D05 says of a moved orchestrator |
| Run start in `delivery.repository.ts` and `agent-session.service.ts`, and `setOpenRunCreatorIfMissing` | Run status `implementing`, start time, creator | No field of a record follows from them, except an owner taken from the Run's creator |

The todo deletion is covered: `update` writes `last_session_update_at` and `updated_at`, and `start`, the other caller of `replaceTasks`, writes `updated_at`.

## Deviations

- Launches that ended without an Execution need a second statement, `endedLaunches`, which level 1 also uses, because a cancelled launch changes the counts. `changedIds` keeps the signature of the Brief.
- A queued launch without an Execution is judged by the `updated_at` of the queued launches that every live read already holds. `QueuedLaunch` has that column now.
- `changedIds` finds the queue request of an Execution through its Run, which has an index. No index starts with `task_id`.
- There is no index on `parent_execution_id` of queue requests. `endedLaunches` looks in the Runs of the given sessions, the open Runs and the Runs written since the cursor.

## Known limitations

- A field a record takes from another record does not mark it changed: an Issue's title or key, a Brief's title, a parent's title, and an owner inherited from the parent.
- A cancelled launch in a closed Run with no agent of the orchestrator, and not written since the cursor, is not reported.
- A cancelled launch under an agent of a hidden Project is not reported.
- Level 1 does not send `deleted` for an orchestrator that ended more than 24 hours ago and was listed only for a queued launch that was then cancelled.
- No query plan was captured.

## Follow-up actions

- The orchestrator: run the typecheck and ESLint on powerhouse before the merge.
- The orchestrator: decide whether the writers above need a time, in a change of their own.
