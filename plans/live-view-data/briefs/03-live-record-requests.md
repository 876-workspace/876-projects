# Live record requests

## Objective

The API answers the five read requests of the plan with the records of Phase 2, one level at a time, within the size limits, and shows each viewer only what they may see.

Read `../guidance/02-worker-setup.md` first: where to work, what you may run and what other workers hold.

## Scope

| File | Content |
| --- | --- |
| `apps/api/src/modules/agent-sessions/live-record.routes.ts` | Paths and guards |
| `live-record.schemas.ts` | Parameters |
| `live-record.controller.ts` | Request to service |
| `live-record.service.ts` | Choice of records, order, pages, viewer rules |
| `live-record.repository.ts` | The statements |
| `live-record.mapper.ts` | Row to record, pure |
| `agent-session.routes.ts`, `agent-session.service.ts`, `agent-session.mapper.ts`, `agent-session.live.ts` | Mount and exports only |
| `apps/api/src/http/errors.ts`, `apps/api/src/http/internal-auth.ts` | Error code, name of the missing right |
| Tests, see Verification | |

All new files are in `apps/api/src/modules/agent-sessions/`. Phase 2 must be in your branch. Read `../plan.md` and every Decision first. D03, D04 and D06 are the rules of this phase.

## Current behaviour

What to reuse, and where it is:

| What | Where |
| --- | --- |
| Sessions to list: open ones, those ended in the last 24 hours, and their ancestors | `listOutlines`, `agent-session.tree-repository.ts:171` |
| One session with its ancestors, siblings and everything under it | `lineageOutlines`, same file, line 255 |
| Placing outlines in a tree | `outlineTree`, `agent-session.service.ts:834` |
| Hiding sessions of unreadable Projects, and moving their children up | `sessionsInScope`, same file, line 3016 |
| Transaction, tenant and errors | `execute`, same file, line 138 |
| Health and last activity | `sessionPresence`, `agent-session.mapper.ts:588` |
| Harness, model and effort | `sessionIdentity`, same file, line 645 |
| Title | `titleCandidates` (line 863) and `workNameCandidates` in `sdk/src/agent-work-name.ts:74` |
| Activity line | `liveActivity` (line 917) and `resolveCurrentTool` (line 251) |
| Owner and account of a session | `ownerOf` in `agent-session.live.ts:24`, `listOwnershipFacts` in `agent-session.repository.ts:1107` |
| Names of owners that no claim names | `nameOwners`, `agent-session.live.ts:67` |
| Cloud agents, which are left out | `isHandoffSession`, `apps/api/src/modules/delivery/handoff-runtime.ts:15` |
| States of a queued launch | `WAITING_STATES` and `HOLDING_STATES`, `apps/api/src/modules/execution-requests/execution-request.policy.ts:23` |
| Several queries in one statement | `readSections`, `apps/api/src/db/json-sections.ts:22` |

Export the private functions that you use. Do not copy them. The old route `/delivery/agent-sessions/live` and its code stay until Phase 5.

## Requirements

### 1. Routes

In `createAgentSessionRouter`, mount `createLiveRecordRouter()` with the same `auth` list and `attachOrganizationProjectScope()` on every route:

```text
GET /delivery/live/orchestrators
GET /delivery/live/orchestrators/:orchestratorId
GET /delivery/live/orchestrators/:orchestratorId/agents
GET /delivery/live/agents/:agentId
GET /delivery/live/agents/:agentId/todos
```

The controller builds the viewer exactly as `live` in `agent-session.controller.ts:84` does: `userId` from `getActorUserId`, `admin` from `isEffectiveAdmin`, and the readable Projects from `getRequestProjectAccessScope`. Add `/delivery/live/` to the condition at `apps/api/src/http/internal-auth.ts:119`, so that a refused worker token names `execution.self.read`. Do not add the routes to `delivery.worker-authorization.ts`.

### 2. Parameters

Express gives a repeated key as an array and a single one as a string, under the literal name `expand[]` or `state[]`. Use strict objects with these literal names, not the `object` helper of `agent-session.schemas.ts`, which changes the spelling.

| Parameter | Rule |
| --- | --- |
| `scope` | `mine` (default) or `team` |
| `project` | A Project id; keeps orchestrators on that Project |
| `machine` | A Machine id |
| `harness` | Goes through `harnessCatalogKey`; compared with the orchestrator |
| `limit` | From `LIVE_LIMITS`. Above the maximum: `projects/invalid-request` with `param: "limit"` |
| `starting_after` | Id of the last record of the page before |
| `state[]` | One or more of `LIVE_STATES` |
| `parent` | Id of an agent, or of the orchestrator itself: only its direct agents |
| `expand[]` | `parseLiveExpand`; an unknown path gives `projects/invalid-request` with `param: "expand"` and the path in the message |

A list request that expands `agents` or `todos` has a default and highest `limit` of `LIVE_LIMITS.expanded`. An unknown parameter is refused.

New error in `apps/api/src/http/errors.ts`: `live/not-found`, "This agent is not in the live view, or you cannot read its Project.", 404. An unknown id, an id of another organization, a hidden Project and an agent given as an orchestrator all give this same answer.

### 3. State

One pure function in `live-record.mapper.ts`, and the same rules once more in SQL for the counts. First match wins:

| Row | State |
| --- | --- |
| `sessionOutcome` is `failed` | `failed` |
| `sessionOutcome` is anything else | `finished` |
| `status` is `completed`, `canceled` or `cancelled` | `finished` |
| `status` is another ended status, or `finishedAt` is set | `failed` |
| The Run is `completed` or `canceled` | `finished` |
| The Run is `failed` | `failed` |
| `status` is `queued`, or the runtime binding is `pending` | `queued` |
| Else | `running` |

`outcome` is `sessionOutcome`. Without one it is `completed` or `cancelled` when the execution status says so, else null.

`health` is `sessionPresence(...).state` for a running agent. If that returns `ended`, because a process was seen to exit and no end is recorded, `health` is `stalled`.

### 4. Queued launches

Read the open `RunDispatchItem` rows of the tenant whose state is `requested`, `queued`, `blocked`, `reserved` or `starting`. `taskId` is the id of the future Execution, `parentExecutionId` its parent.

| Execution with that id | Result |
| --- | --- |
| None | A `live.agent` with state `queued`, from the row alone |
| State `queued` | One record from the Execution, with `queue` from the row |
| Any other state | The Execution alone; `queue` is null |

For a record from the row alone: `run`, `issue` and `brief` are `runId`, `issueId` and `briefId`; the project is that of its Run; the title is that of the Brief; `machine` is `machineId`; harness, model, effort and account are null; the owner is the owner of its parent; `stage` is `planning`. `queue` is `{ reason: reasonCode, detail: reasonDetail, since: createdAt }`. A queued Execution without an open row has `queue: { reason: null, detail: null, since: createdAt }`.

### 5. Level 1

1. `listOutlines` with the window of `list` (`agent-session.service.ts:3034`), without cloud agents, placed with `outlineTree`, then `sessionsInScope` with the readable Projects. Add the queued launches under their parents.
2. Keep each root that is running or queued, or has such an agent at any depth.
3. Read the ownership facts of the kept trees in one call. Resolve owners from the root down with `ownerOf`.
4. Filter by `scope`, `project`, `harness`, then `machine`. The `machine` filter compares only sessions whose machine the viewer may see: the orchestrator itself or an agent under it that has not ended.
5. Sort by `started_at`, newest first, then by id, so that a page does not move when somebody is active. Use `created_at` when nothing has begun.
6. Cut the page after `starting_after`. An id that is not in the filtered list gives `projects/invalid-request` with `param: "starting_after"`.
7. Read the rows, the counts and the expanded records of the page only.

### 6. Counts

`agentCounts(tx, tenantId, rootIds, readableProjectIds?)` in the repository, for level 1. One statement: a recursive walk down from each root over `parent_execution_id`, at most 10 hops, with a `LATERAL` lookup by index like `lookup` in `agent-session.tree-repository.ts:91`. It has no time window: agents that ended days ago count.

- A worker with no parent and a depth above 0 hangs under the root of its Run. Take the CTEs `run_root` and `strays` from `lineageOutlines`.
- The walk goes through an agent of a hidden Project, but does not count it.
- Count each id once, also if stored parents form a circle.
- Leave out cloud agents (runtime provider `handoff`), and the root itself.
- Add the queued launches without an Execution whose parent is in the walk and whose Run's Project is readable.
- Return a row for every root, with zeros where there is nothing.

```ts
export async function agentCounts(
  tx: Prisma.TransactionClient,
  tenantId: string,
  rootIds: readonly string[],
  readableProjectIds?: ReadonlySet<string>
): Promise<Map<string, LiveAgentCounts>>
```

### 7. Level 2 and single records

`placeOf(tx, tenantId, id, readable)` reads `lineageOutlines`, removes cloud agents, places the outlines, applies `sessionsInScope`, adds the queued launches, and returns the node, its root and its parent. It returns nothing for an id that is not in the viewer's tree. For an id without an Execution it looks for the queued launch first and places its parent.

| Request | Id must be | Else |
| --- | --- | --- |
| `/orchestrators/:id` and `/agents` below it | A root of the viewer's tree | `live/not-found` |
| `/agents/:id` | A session below a root | `live/not-found` |
| `/agents/:id/todos` | Any session of the tree | `live/not-found` |

An ended orchestrator can still be read by its id. An agent under a hidden orchestrator is a root for this viewer, so it is read as an orchestrator.

The tree of `placeOf` has every agent under the orchestrator. Work out the states, the counts of each agent and the order from it in TypeScript, without another statement. Order: running, queued, failed, finished; within each the newest `started_at` first, then the id. `parent` filters on the direct parent. `starting_after` is looked up among all agents of the orchestrator, so a page continues also when that agent has changed its state since. A caller may then see a record twice and replaces it by id.

### 8. Rows

`recordRows(tx, tenantId, ids)` reads one page in one statement with `readSections`: the Execution's columns that the functions above need, the Run (title, Project, status), its Issue and the assigned Issue (id, key, title, Goal, creator), the Brief (id, title), the runtime binding, `last_mcp_activity_at` and `last_runtime_event_at`, the title of the direct parent, `todo_counts`, the first todo in progress, the first pending and the last done todo for the title, the id of the newest report that is not of kind `recovery`, and the newest open tool item. Build this on the existing statements in `agent-session.tree-repository.ts`; do not call `sessionDetails`, which reads events and files.

- `issues` of an orchestrator: its own Issue, then the Issues of its todos in the order of the todos, each once, at most 5. Leave out Issues of Projects the viewer cannot read, and the standing Issue of sessions without an Issue (`UNPLANNED_ACTOR_ID`, `apps/api/src/modules/agent-sessions/agent-session.mapper.ts:46`). `issue` of an agent follows `mapSession` (line 1035).
- `title` is the first of `titleCandidates`, cut with `liveText`. Two agents may have the same title: a page does not know the others, and the ids tell them apart.
- `last_active_at` is the last activity of `sessionPresence`.
- `machine` and `account` follow D06: present for the owner, admins and service credentials, absent for others. `queue.detail` too.

### 9. Todos

`id`, `title`, `status` (the mapping of `taskStatus`, `agent-session.mapper.ts:733`, which you export), `position` and the three times, ordered by position, then id. A queued launch without an Execution has an empty list.

### 10. Expanded records

Read each kind once for the whole page. `project`, `goal`, `issue`, `brief` and `execution_report` come from their tables; use the public functions of the owning module where one takes a list of ids, as the rules ask. `user` uses the claim's name, then `nameOwners`. `goal` has the Goal's `key` and `name`.

`agents` holds the first 10 records in the order of level 2, `has_more`, and as `url` the path of that list. `todos` likewise. An Issue, Goal or Project the viewer cannot read stays an id.

### 11. Cursor

`cursor` of a list is `lc_` and the base64url of the server's time in Unix seconds, taken before the first read. Put `liveCursor(seconds)` in the mapper. Phase 4 reads it. A list of todos has none.

## Constraints

- No migration and no new table. If a statement needs an index, write it under Known limitations with the query plan.
- The number of statements of a request does not depend on the number of agents. Only a level 1 request that expands `agents` reads each of its at most 10 orchestrators.
- Never call `list` of the session service or `treesOf`: they build full sessions.
- The service does not use `req` or `res`, and only the repository uses Prisma.

## Out of scope

Changes since a cursor, the removal of the old route, and all callers.

## Verification

Tests to write:

| File | Cases |
| --- | --- |
| `live-record.mapper.test.ts` | Every row of the state table; health of an exited process; an absent, a null and a present machine; the longest record of each kind is within `LIVE_SIZES` |
| `live-record.routes.test.ts`, in the style of `agent-session.live.test.ts` | `mine` and `team`; a member does not see another's machine, account and `queue.detail`; admin and service credential do; the `machine` filter does not find a hidden machine; the limit and an unknown `expand[]` are refused; an expanded list forces the limit |
| `__tests__/live-records.integration.test.ts`, with a database | See below |
| `apps/api/src/http/__tests__/project-access-matrix.integration.test.ts` | Add the list to `ORG_LIST_GET_SURFACES` (line 1641), and the four paths with an id to the exercised paths (line 1628), each with a check that a hidden session gives 404 |

The database test builds the example of the plan: 6 orchestrators, each with 20 finished, 10 queued and 5 running agents, half of the queued ones only as `RunDispatchItem`. Use ids of real length: 32 characters after the prefix. It checks:

1. Level 1 has 6 records, counts of 10, 5, 20, 0 and 35, and at most 6,000 characters.
2. Level 2 with 20 records is at most 24,000 characters; running agents come first; the pages together hold all 35 once.
3. The counts of level 1 equal the counts worked out from the tree of level 2, also with a failed agent, a grandchild, a circle of parents and an agent in a hidden Project.
4. A queued launch keeps its id when its Execution begins.
5. The number of statements is the same with 5 and with 200 finished agents under one orchestrator. Use `withDatabaseQueryCount`, as in `session-tree.integration.test.ts:33`.

Commands: `pnpm --filter @876/projects-api exec vitest run` with the changed test files and `src/modules/agent-sessions`, then `pnpm --filter @876/projects-api test:delivery-db src/modules/agent-sessions` with the throwaway database described in `apps/api/README.md:196`, the access test with `pnpm --filter @876/projects-api test:knowledge-db src/http/__tests__/project-access-matrix.integration.test.ts`, and `pnpm --filter @876/projects-api typecheck`. If you cannot start Postgres, write the database tests, say "Not run" and the reason; the orchestrator runs them.

## Deliverables

The code, the tests, a changeset for `@876/projects-api` (minor), and `plans/live-view-data/reports/03-live-record-requests.md` with the measured size of each level and its number of statements.
