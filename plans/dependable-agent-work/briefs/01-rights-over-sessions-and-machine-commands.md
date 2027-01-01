# Rights over sessions and machine commands

Issues: PROJ-1551, PROJ-1604, PROJ-1556, PROJ-1559, PROJ-1605, PROJ-1606. Report: `reports/01-rights-over-sessions-and-machine-commands.md`. Follow D01.

## Objective

Nobody changes, ends or starts the work of another person, and only a machine handles its own commands.

## Scope

- `apps/api/src/modules/agent-sessions`: `agent-session.routes.ts`, `agent-session.controller.ts`, `agent-session.owner.ts`, and the lookup of the owner in `agent-session.repository.ts`
- `apps/api/src/modules/delivery`: `delivery.commands-*.ts`, `delivery.worker-authorization.ts`
- the daemon's client of these routes in `cli/src/daemon`, if it leaves out a token today

## Faults to repair

| Issue | Fault | Where | What is wrong | Wanted |
| --- | --- | --- | --- | --- |
| PROJ-1551 | Agent sessions open to writes by every member of the Project | `agent-session.routes.ts:140-149`, `agent-session.controller.ts` `update` and `end` | The routes check write access to the Project and nothing about the owner of the session. | Decision D01. |
| PROJ-1604 | Tools of a chat without a session able to end any session | `mcp/src/agent-session-tools.ts:1508` | The check of ownership runs only when the connection has a session, had one that ended, or holds the token of a worker. | The call is refused, as it is for a chat with a session. |
| PROJ-1556 | Workers able to start queued work of another session | `delivery.worker-authorization.ts:265`, `delivery.commands-service.ts:138` `submitDaemonCommand` | A worker names itself as the one who asks, and the execution is looked up by organization only. | Only an execution whose parent or launcher is the caller, with rights the caller holds. |
| PROJ-1559 | Machine commands open without the token of the machine | `apps/api/src/modules/delivery/delivery.commands-service.ts:103`, `verifyOptionalMachineToken`, used at 293, 346 and 390 | The check passes when no token is sent. The routes ask only for the internal key and the module. | Only the machine reads, takes and answers its commands. |
| PROJ-1605 | Key of an Issue shown to readers without access to its Project | `apps/api/src/modules/agent-sessions/agent-session.mapper.ts:1090` | Sessions are limited by the Project of their Run. `live-record.mapper.ts` hides such an Issue, and this older view does not. | The Issue is hidden, as in the live list. |
| PROJ-1606 | Rights asked from Core while the database is locked | `apps/api/src/modules/agent-sessions/agent-session.service.ts:1879`, `start` | The transaction holds its locks during the call. `update` in the same file avoids this and says why. | The rights are asked before the transaction. |

Confirm each one in the code first. Where an entry is not true any more, write that in the report and change nothing for it.

## Current code

- `guardSessionWrite` is `requireProjectAccessVia(projectIdForSessionParam, 'write')`. A delegated token is limited further by `delivery.worker-authorization.ts` (own session, or a direct child without a live process). The credential of a person is not.
- `ownerOf` in `agent-session.owner.ts` already names the person a session works for: the claim of its Issue, its orchestrator, then the private machine it runs on. It says why the creator of a Run is not used.
- `userIsOrganizationAdmin` or its like in `apps/api/src/platform/workspace-membership.ts` answers true, false, or null when Core cannot be read.
- The MCP server and the hooks act with the credential of the person, so a person's own chats reach each other's sessions. That stays allowed by D01 after a takeover and for a session that has ended.

## Target design

1. One function decides: `mayWriteSession(actor, session)`. It follows the table of D01 and is called by the routes `update`, `end` and every other route that changes a session by its id. Look for them: takeover, reparenting, `check-path` and the claims.
2. The owner comes from `ownerOf`. A session without a known owner can be written by its Project's members as today, and the answer of `retrieve` shows that it has none. Write in the report how often that can happen.
3. A refusal uses an error of its own, says whose session it is when the caller may read that, and names the step that would allow it. A caller without read access gets "not found", as today.
4. When Core cannot say if the caller is an admin, the answer is a temporary error and never a yes.
5. An admin's write to the session of another person leaves an event with the name of the admin.
6. `submitDaemonCommand` with a delegated token accepts only an execution whose `parentExecutionId` or launcher is the caller, in the status queued. Capabilities and grants in the body are held against those of the caller, as `POST /delivery/executions/:executionId/delegation-tokens` does. Use the same helper.
7. The three uses of `verifyOptionalMachineToken` require the token. The function loses "optional". Check first that the daemon sends it in all three calls and after a renewal of the enrollment.
8. The tools refuse an update or end for a named session that this connection neither started nor owns, also when it has no session of its own.
9. The session tree hides an assigned Issue of a Project that the reader may not open, with the same function as `live-record.mapper.ts`.
10. `start` asks for the rights on the Project of a session it finds again before the transaction, as `update` does.

## Tests to write

| Case | Expected |
| --- | --- |
| Another member with write access updates or ends a session | Refused, nothing changed |
| The owner from a second chat ends their own ended or taken over session | As today |
| An admin ends the session of a member | Done, with an event |
| Core cannot be read, caller is not the owner | Temporary error |
| A worker starts a queued execution of another session | Refused |
| A worker starts its own queued child with more rights than it holds | Refused |
| Commands of a machine are read, taken or answered without or with the wrong token | Refused |
| A session without an owner | As decided in step 2 |

## Constraints

PROJ-1496 also covers the closing of Runs and claims. That part is not in this phase.

## Acceptance criteria

- [ ] Every route that changes a session by its id goes through the one function. The report lists the routes.
- [ ] The matrix test of project access covers a member, the owner, an admin and a worker.
- [ ] No caller of the present tools loses a call that D01 allows.
- [ ] Each fault of the table is repaired, or the report says why not.

## Verification

The tests of `agent-sessions`, `delivery` and `project-access-matrix`, `pnpm test:api:delivery-db` with PostgreSQL, and the typecheck of `apps/api`, `cli` and `mcp`.
