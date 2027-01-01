# Rights over sessions and machine commands

## Summary

Nobody changes, ends or starts the work of another person, and only a machine handles its own commands. One function decides who may change a session, and every route that changes one by its id asks it. All six faults of the Brief were true in the code, and all six are repaired.

## Cause

| Issue     | Cause                                                                                                                                                                 |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PROJ-1551 | `update` and `end` of a session asked for write access to the Project. Nothing asked whose session it is.                                                             |
| PROJ-1604 | The tools compared the named session with their own only when the connection had one.                                                                                 |
| PROJ-1556 | A worker named itself as the one who asks. The Execution it started was looked up by organization only, and the rights it handed over were not compared with its own. |
| PROJ-1559 | The check of the machine token passed when no token was sent.                                                                                                         |
| PROJ-1605 | Sessions were limited by the Project of their Run. The Issue a session works on can belong to another Project.                                                        |
| PROJ-1606 | `start` asked Core for rights on a session it found again inside the transaction.                                                                                     |

## Changes

- `mayWriteSession` in `agent-session.owner.ts` holds the table of D01. `agent-session.access.ts` finds the caller and the owner, answers the refusal and records the change of an administrator.
- The refusal is `agent-sessions/not-yours` (403). It names the person and the step that allows the change. A caller without access to the Project still gets "not found". When Core cannot say whether the caller is an administrator, the answer is `projects/identity-unavailable` (503), and the hooks keep the update and send it again.
- An administrator's change leaves the event `execution.changed-by-admin` with their name, the owner and the route.
- `retrieve` answers `userId` and `userName` of the owner, and null when there is none.
- `delegate_start` by a worker needs a queued Execution whose parent or launcher is the caller. Rights in the body go through the same helper as `delegation-tokens`.
- `verifyMachineToken` is required to read, take and answer commands. The daemon sends its token in all three, read again for each call, so a renewed enrollment counts at once. The three methods of the SDK take the token as an argument.
- The tools refuse an update or end of a named session that this connection neither started nor owns, also without a session of its own.
- The single session, the list, the tree and the answers to `start`, `update` and `end` hide such an Issue with `mayShowIssue`, the function of the live list.
- `start` asks the rights before the transaction. If the session appears in between, it asks once more and starts again.

### Routes that go through the function

| Route                                                                                                                     | Also allowed for the host                 |
| ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `POST agent-sessions/:sessionId/update`, `end`, `path-check`                                                              | The machine with its token                |
| `POST agent-sessions`, when it finds a session again, takes one over, or names a parent                                   | The machine with its token                |
| `POST issue-claims/claim-or-create`, for the session it names                                                             | The machine with its token                |
| `PATCH executions/:executionId`, `accept`, `restart`, `access-requests`, `notices/seen`                                   | The machine with its token                |
| `POST executions/:executionId/cancel`, `relaunch`, and `daemon/commands` with `delegate_start`                            | The machine with its token                |
| `executions/:executionId/reports`, `report`, `usage`, `runtime-binding`, `runtime-update`, `changes`, `delegation-tokens` | The machine with its token, and its owner |

Takeover and reparenting have no route of their own: a takeover is a `start`, and a new parent is an `update`. `cancel`, `relaunch` and `delegate_start` had no check of the Project either. They have it now. `launch-recipes` of an Execution is left out because it changes nothing.

### Files outside the Scope of the Brief

- `agent-session.access.ts` is new. `agent-session.service.ts` changed for PROJ-1606 and `live-record.mapper.ts` shares its function.
- `delivery.routes.ts`, `delivery.access.ts`, `delivery.execution-service.ts`, `delivery.repository.ts` and `delivery.machine-service.ts` hold the routes, the Project and the launcher of an Execution, and the check of a machine token.
- `mcp/src/agent-session-tools.ts` for PROJ-1604, `cli/src/session-updates.ts` to keep an update after the temporary error, and `sdk/src/resources/machines.ts` for the token.
- `errors.ts`, `local-service.ts`, the event type in the SDK and its two labels in the web app.

### After the review of `9607a66c5`

All five points were true in the code and are repaired.

1. **An agent without a person** is never the service itself. It acts for the owner of the session it names as its own, else for that session's launcher. Without either it is a person without a name, who may change only a session without an owner.
2. **A parent** is checked like a change. `start` with a parent, also on a Brief, and `update` with `parentId` ask the same function for the parent. An attempt that is there already keeps its parent, and a machine that starts a planned worker keeps its way.
3. **The owner is read again** in the transaction of `update` and `end`, after the session is locked. When it changed, the rights are asked once more. An update that repeats what is recorded writes only the time and the current activity, without that lock, and is not read again.
4. **`cancelExecution` of the daemon** sends the machine token.
5. **A worker session that nobody took:** the tool cannot tell its worker from another chat that learned the id. It leaves that to the API, which now refuses a connection that names nobody once the session has an owner. The comment of the function says so.

## Own decisions

- **A service key that names no person and is no agent** may write as today. The daemon, the cron jobs and the web server use it.
- **The machine that runs a session** may change it: with its token on every route above, and as its owner where a launch or a report comes from that machine. Without this, a worker that one person sends to the machine of another could not report.
- **The owner of a private machine** counts as the person of what runs there, also when the session is under an orchestrator of somebody else.
- **The local edition's operator** counts as no person, because it stands for everybody there.
- **Two chats of one person** stay a matter of the tools, as D01 says. A tool without a session of its own may still act on a child that was made and never taken: no process, no native session.
- **Ended sessions** answer `agent-sessions/ended` as before, after the check of rights.
- **A hidden Issue** gives an empty `issueId`, no key, no Goal, and "Agent session" where the title was that of the Issue.

## How often a session has no owner

Its owner is unknown when it has no claim that names a person, no parent with an owner, and does not run on a private machine. That is the case for a session that hooks or a plain service key start on a machine of the organization and that claims no Issue, for imported history, and for everything in the local edition. A planned worker has the owner of its orchestrator, and a session that claims an Issue has one from then on. Counting them needs the live database, which this phase may not read. This counts them there:

```sql
SELECT count(*) AS roots,
       count(*) FILTER (WHERE NOT EXISTS (
         SELECT 1 FROM projects_issue_claims c
         WHERE c.tenant_id = e.tenant_id AND c.execution_id = e.id
           AND c.owner_user_id IS NOT NULL
       ) AND NOT EXISTS (
         SELECT 1 FROM projects_execution_runtime_bindings b
         JOIN projects_machines m ON m.tenant_id = b.tenant_id AND m.id = b.machine_id
         WHERE b.tenant_id = e.tenant_id AND b.execution_id = e.id
           AND m.visibility = 'private'
       )) AS without_owner
FROM projects_executions e
WHERE e.parent_execution_id IS NULL AND e.session_title IS NOT NULL;
```

## Verification

| Check                                                                                                                        | Result                                                                                                                                                                                                                                           |
| ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GitHub's own checks on `7380aba15`                                                                                           | `verify`, `attribution` and `metadata` pass                                                                                                                                                                                                      |
| `apps/api`, the whole suite without a database                                                                               | 7,223 passed, 888 skipped (they need a database)                                                                                                                                                                                                 |
| `pnpm test:api:delivery-db` with PostgreSQL 16                                                                               | 513 passed, 3 failed. The same 3 fail without this phase: `session-tree` (a revision that stays while time changed the answer), `live-records` (6007 characters, the limit is 6000), `work-handoffs.settlement` (two rows, the test wants one)   |
| `project-access-matrix` with PostgreSQL 16, with the case of member, owner, administrator, worker and agent without a person | 10 passed                                                                                                                                                                                                                                        |
| `cli`, the whole suite                                                                                                       | 2,963 passed, 1 failed, 1 skipped. The failure depends on the speed of the computer: it comes and goes, also on the code before this phase. With the git settings of this cloud computer 3 more tests fail, because it rewrites GitHub addresses |
| `mcp`, the whole suite                                                                                                       | 1,216 passed, 3 expected failures                                                                                                                                                                                                                |
| `sdk`, the whole suite, before the review                                                                                    | 2,191 passed                                                                                                                                                                                                                                     |
| Typecheck of `apps/api`, `cli` and `mcp`; `sdk` and the web app before the review                                            | No errors                                                                                                                                                                                                                                        |
| ESLint on the changed files                                                                                                  | No new error. 3 older `prefer-const` errors in `cli/src/daemon/index.ts`                                                                                                                                                                         |
| The new tests on the code before                                                                                             | They fail there                                                                                                                                                                                                                                  |

## Not run

- Two real accounts, a real daemon and a renewed enrollment on a real machine. The runbook does the first in the review. The renewal is covered by a test of the daemon's client only.
- The web tests, except those of `features/activity` and `features/delivery` (254 passed). In the web app only two labels for the new event changed.
- The query for sessions without an owner on live data.

## Known limitations

- `restart` or a remote resume of a teammate's session from a shared machine with a personal credential is refused now. The machine itself can still do it.
- A daemon from before this change does not send its token with commands. Once the API is deployed, it can take no command until it is rebuilt and restarted, as step 3 of the release does.
- The record of an administrator's change is written after the change. If that write fails, the change stands and the log says so.
