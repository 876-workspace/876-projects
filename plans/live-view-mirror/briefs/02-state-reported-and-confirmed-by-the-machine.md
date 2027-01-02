# State reported and confirmed by the machine

Issues: PROJ-1820, PROJ-1808, PROJ-1810, PROJ-1811. Report: `reports/02-state-reported-and-confirmed-by-the-machine.md`. Follow D01, D03 and D05.

## Objective

A machine reports all its sessions in one request, and the server answers which of them it holds the same. The server knows when each was last confirmed.

## Scope

- `sdk/src`: new `session-states.ts`, `types`, `resources`, `contracts` export
- `apps/api/src/modules/delivery`: `delivery.routes.ts`, `delivery.machine-controller.ts`, `delivery.machine-service.ts`
- `apps/api/src/modules/agent-sessions`: new `session-state.service.ts` and `.repository.ts`, `agent-session.service.ts` (`replaceTasks`), `agent-session.activity.ts`, `agent-session.repository.ts` (`touch`), `agent-session.mapper.ts` (`liveActivity`)
- `apps/api/src/http`: the three callers of `agentSessionActivity`
- `apps/api/prisma`: one migration

## Current code

- `delivery.machine-service.ts:463`, `machineOpenSessions`: how a route checks the token of a machine and reads the sessions bound to it. Copy this check.
- `agent-session.service.ts:460-690`, `replaceTasks`: matches by normalized title (`:533`) and keeps one entry in progress (`:492-545`).
- `agent-session.activity.ts` and its callers in `internal-auth.ts:172`, `scoped-auth.ts:45` and `:63`, `session-auth.ts:171` run before the access check. `touch` (`agent-session.repository.ts:1082`) also writes `heartbeatAt` of the binding.
- `liveActivity` (`agent-session.mapper.ts:941`) keeps an old line while `workSignalAt` is fresh.

## Target design

1. **Shared rules** in `sdk/src/session-states.ts`, without Node imports except a hash that also runs in the Worker:

   ```ts
   export const SESSION_STATE_EVERY_MS = 60_000
   export const SESSION_STATE_OLD_AFTER_MS = 180_000
   export const SESSION_STATE_LIMITS = { sessions: 100, todos: 200, title: 300 }
   export type ReportedTodo = {
     /** The id the tool gives the entry, else its position as text. */
     key: string
     title: string
     status: 'pending' | 'in_progress' | 'done' | 'skipped'
   }
   export function normalizeTodos(todos: readonly ReportedTodo[]): ReportedTodo[]
   export function todosFingerprint(todos: readonly ReportedTodo[]): Promise<string>
   ```

   `normalizeTodos` trims, joins white space, cuts a title at 300 characters without splitting a surrogate pair, drops empty titles and keeps the order. The fingerprint is the SHA-256 in hex of `JSON.stringify(todos.map(({ key, title, status }) => [key, title, status]))` after normalizing. Machine and server call the same two functions.

2. **Route** `POST /v1/organizations/:organizationId/delivery/machines/:machineId/session-states`, header `x-876-machine-token`, no other credential. Body:

   ```ts
   {
     sessions: {
       session: string                       // agex_...
       process: 'running' | 'exited' | null  // null for a sub-agent, which has none
       /** Null when the tool keeps no list, or its record cannot be read. */
       todos: { fingerprint: string; items?: ReportedTodo[] } | null
       unreadable?: string                   // short reason, at most 200 characters
       activity?: { text: string; kind: AgentActivityKind; at: number } | null
       model?: string; effort?: string
       folder?: string; branch?: string
     }[]
   }
   ```

   Answer: `{ object: 'list', data: { session: string; state: 'confirmed' | 'todos-needed' | 'refused'; reason?: 'not-on-this-machine' | 'session-ended' | 'not-found' }[] }`, one entry for each sent, in the same order.

3. **Handling of one entry.** Read all sessions, bindings and stored fingerprints of the request in one statement.

   | Stored and sent | What happens | Answer |
   | --- | --- | --- |
   | Session of another tenant, or unknown | Nothing | `refused`, `not-found` |
   | Neither it nor its root is bound to this machine | Nothing | `refused`, `not-on-this-machine` |
   | Ended | Nothing | `refused`, `session-ended` |
   | `todos` null | Only activity and process are confirmed | `confirmed` |
   | Same fingerprint | `todosConfirmedAt` moves, in one update for all such entries | `confirmed` |
   | Other fingerprint, no `items` | Activity is stored | `todos-needed` |
   | Other fingerprint with `items` that give it | The list is replaced in a transaction of its own | `confirmed` |
   | `items` do not give the fingerprint | Nothing of the list | The request is invalid, and the field is named |

   A failure of one entry does not undo another. `items` go through `withoutSecrets`; the fingerprint is computed before that and stored as sent.
4. **Columns** on `Execution`: `todoSource` (`tool` or `hand`, null until there is a list), `todosFingerprint`, `todosConfirmedAt`, `activityConfirmedAt`, `stateUnreadable`. On `RunTask`: `nativeKey`, unique with `assignedExecutionId` where not null.
5. **`replaceTasks`** matches by `nativeKey` first, then by title for entries without one. Each status is stored as sent. `current_todo` of the live record is the entry in progress with the newest `startedAt`.
   An empty list with `todoSource` `tool` is not applied when every stored entry is done; its fingerprint is still stored (D01).
   A list by hand on a session with the source `tool` changes only `issueId` and `workerExecutionIds` of entries whose title matches. The answer carries `todosIgnored: true`.
6. **Activity.** `agentSessionActivity` runs only for an answered call below status 400. Use `res.once('finish')` with the background helper in `http/shared-cache.ts:44`, so that it also finishes on Workers. `touch` no longer writes to the binding. Only the machine and the daemon's runtime updates do.
   `liveActivity` judges a stored line by `activityConfirmedAt`, else by its own time, and never by other signals. An open tool from runtime events stays as today.
7. Reading `activity` in this route replaces `sessionActivity*`, with the filter that `activityColumns` applies.

## Tests to write

| Case | Expected |
| --- | --- |
| Machine and server on the same odd list: emoji at the cut, double spaces, 201 entries | Same fingerprint; 201 entries refused by name |
| Two entries in progress | Both stored, the newer start is the current one |
| Entry 3 gets a new title; two entries share a title | Same record and start time; two records |
| One confirmed, one changed, one of another machine in one request | Each handled by itself |
| Token of another machine, no token, a person's session | Refused |
| A call refused by the Project check | No time of the session changed |
| Tool list of 24, then five by hand with a worker link | 24 stay, the link is set, the answer says ignored |
| Empty list after all done, and after one open | Kept, and cleared |
| 100 equal sessions | At most five statements |

## Constraints

- No person and no Run is part of the check of this route. It gives no read access and takes no Issue, parent or outcome.
- Before launch there are no old clients to keep. `projects_session` keeps its input.

## Acceptance criteria

- [ ] Each row of the handling table has a test against PostgreSQL.
- [ ] The report gives the number of statements and the time for 20 equal sessions.
- [ ] `git grep -n "agentSessionActivity("` shows no call before an access check.

## Verification

The tests of `sdk`, `agent-sessions` and `delivery`, `pnpm test:api:delivery-db` with PostgreSQL, `pnpm check:database`, `pnpm check:architecture`, and the typecheck of `sdk`, `apps/api` and `mcp`.

## Already there

- `sdk/src/session-states.ts` with its test and export, from Phase 3a. Step 1 of the target design is done; change it only if the server needs it.
- Phase 1 is live. `Execution.personUserId` exists, and `heardCutoff` and `HEARD_RUNTIME_STATUSES` in `delivery.lifecycle.ts` say when a process is heard. `touch` must no longer make a process look heard.
- A migrated test database is needed before `test:delivery-db`: run `prisma migrate deploy` on it first. Port 55438 on powerhouse asks for a password, so make a cluster of your own and a temporary copy of the config, and remove both. Four tests of that suite fail on `main` (PROJ-1828).
- Leave the two added columns out of the live record. Phase 6 shows them.
