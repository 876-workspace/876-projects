# Changes since a cursor

## Objective

A caller that keeps watching sends the cursor of its last answer and gets only the records that changed since, with a new cursor.

Read `../guidance/02-worker-setup.md` first: where to work, what you may run and what other workers hold.

## Scope

- `apps/api/src/modules/agent-sessions/live-record.*`: one route, its parameters, its service function and one statement
- `apps/api/src/http/errors.ts`: one error
- The tests of Phase 3

Phase 3 is in your branch: read `../reports/03-live-record-requests.md` first. The order of the lists comes from `sdk/src/live-order.ts`. Read `../decisions/D05-changes-come-from-stored-times.md` first.

## Current behaviour

After Phase 3 each list has a `cursor` that nothing reads. `sessionPresence` (`agent-session.mapper.ts:588`) works out the health from stored times and a given moment, so it can be asked for the cursor's moment as well as for now.

## Requirements

### 1. Request

`GET /delivery/live/changes`, with the guards of the other live routes.

| Parameter | Rule |
| --- | --- |
| `since` | Required. A cursor from a list or from `changes` |
| `orchestrator` | With it, the answer is about that orchestrator and its agents. Without it, about level 1 |
| `scope`, `project`, `machine`, `harness` | As in level 1. Refused together with `orchestrator` |
| `limit` | 50, at most 100 |

`expand[]` is refused: a changed record is read with its ids, and the caller already holds the expanded ones.

| Cursor | Answer |
| --- | --- |
| Not `lc_` and a base64url number | `projects/invalid-request`, `param: "since"` |
| More than 5 seconds in the future | `projects/invalid-request`, `param: "since"` |
| Older than `LIVE_CURSOR_MAX_AGE_SECONDS` | New error `live/cursor-expired`: "This cursor is older than one hour. Read the list again.", 410 |

### 2. What has changed

`now` is taken before the first read and becomes the new cursor. `from` is the cursor's time less 5 seconds. A session has changed when one of these is true:

| Source | Test |
| --- | --- |
| Execution | `updated_at`, `created_at`, `last_server_activity_at`, `last_session_update_at`, `session_activity_at` or `finished_at` is at or after `from` |
| Its Run | `updated_at` is at or after `from` |
| Runtime binding | `heartbeat_at` or `runtime_updated_at` is at or after `from` |
| Runtime projection | `updated_at` is at or after `from` |
| Its todos (`assigned_execution_id`) | `updated_at` is at or after `from` |
| Its queued launch (`task_id`) | `updated_at` is at or after `from` |
| Its Issue claims | `updated_at` is at or after `from` |
| Its reports | `updated_at` is at or after `from` |
| Time alone | It is running, and its health at the cursor's time differs from its health now |

Check with a search that each writer of these tables sets the column. `touch` (`agent-session.repository.ts:964`) writes `last_server_activity_at` without `updated_at`, so both are in the list. A deleted todo leaves no row, and `last_session_update_at` covers it: confirm that in `replaceTasks` and `update`.

```ts
/** Those of the given sessions and queued launches with a stored time at or after `from`. */
export async function changedIds(
  tx: Prisma.TransactionClient,
  tenantId: string,
  ids: readonly string[],
  from: bigint
): Promise<Set<string>>
```

It looks up the given ids by index and never searches the tenant's history. A record also counts as changed when any agent under it has changed, at any depth, because its counts can differ.

### 3. Level 1

The candidates are the roots of the outlines of level 1, listed or not, after the rules for hidden Projects.

| Root | Has changed | Answer |
| --- | --- | --- |
| Listed and passes all filters | Yes | The record |
| Passes `scope`, `project` and `harness`, but is no longer listed or no longer passes `machine` | Yes | `{ "object": "live.orchestrator", "id": ..., "deleted": true }` |
| Does not pass `scope`, `project` or `harness` | Either | Nothing |
| Any | No | Nothing |

A caller can get `deleted` for a record it never had, and ignores it.

### 4. One orchestrator

The candidates are the orchestrator and all its agents from `placeOf`, plus the queued launches of its tree that ended since `from` without an Execution. An unknown or hidden orchestrator gives `live/not-found`.

| Record | Answer |
| --- | --- |
| The orchestrator, when it or any agent changed | `live.orchestrator`, first in the list |
| A changed agent in any state | `live.agent` |
| A launch that was cancelled or expired before it had an Execution | `{ "object": "live.agent", "id": ..., "deleted": true }` |

An agent that finished stays a record with state `finished`. It is not deleted.

### 5. Answer

The envelope of a list with `url`, `has_more`, `cursor` and `data`, in the order of the level. With nothing changed, `data` is empty and the cursor is new. When more than `limit` records changed: the first `limit`, `has_more: true` and `cursor: null`.

## Constraints

- No events table, no trigger and no migration.
- Reuse the choice of level 1 and `placeOf` of Phase 3. Do not write a second version of the filters.
- The new cursor is never later than the moment the reading began.

## Out of scope

Pushed updates, and callers.

## Verification

Tests in `live-record.changes.test.ts` with a fixed clock, and in `__tests__/live-records.integration.test.ts`:

1. Nothing changed: an empty list and a new cursor.
2. An agent whose last activity was 14 minutes before the cursor and is 16 minutes old now is returned with health `stalled`, although nothing was written.
3. A write in the same second as the cursor is returned by the next request.
4. An agent two levels down finishes: the orchestrator is returned with new counts.
5. The last agent of an ended orchestrator finishes: `deleted` for the orchestrator.
6. A teammate's orchestrator changes: `scope=mine` returns nothing about it, not even `deleted`.
7. A change in a hidden Project returns nothing.
8. 101 changed agents with `limit=100`: `has_more` and a null cursor.
9. A cursor of 61 minutes, a broken one and a future one give the errors of the table.
10. Applying the changes of ten steps to the first list gives the same records as reading the list at the end.

Add the path to the access test, with `since` built for the test. Run the commands of Phase 3.

## Deliverables

The code, the tests, one line more in the changeset of Phase 3, and `plans/live-view-data/reports/04-changes-since-a-cursor.md` with the size of an answer where 3 of 35 agents changed.
