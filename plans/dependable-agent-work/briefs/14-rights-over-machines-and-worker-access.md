# Rights over machines and worker access

Issues: PROJ-1620, PROJ-1621. Report: `reports/14-rights-over-machines-and-worker-access.md`.

## Objective

Nobody takes the machine of another person out of use, stops work on it, or changes the access of another person's worker.

Read `../decisions/D08-who-may-control-a-machine.md` and `../decisions/D01-who-may-change-a-session.md` first. Phase 1 must be in your branch.

## Scope

- `apps/api/src/modules/delivery`: `delivery.routes.ts`, `delivery.machine-controller.ts`, `delivery.machine-service.ts`, `delivery.machine-repository.ts`, `delivery.commands-service.ts`, `delivery.commands-controller.ts`, `delivery.relaunch-service.ts`, `delivery.delegation-service.ts` and its controller, `delivery.worker-authorization.ts`
- `apps/api/src/modules/agent-sessions/agent-session.access.ts`, only to reuse it
- `apps/api/src/http/errors.ts`, `sdk/src/resources/machines.ts`, `cli` and `mcp` where they show a refusal
- The fleet page under `src/features/fleet`, only where a button for these actions stands

## Faults to repair

| Issue | Fault | Where | What is wrong | Wanted |
| --- | --- | --- | --- | --- |
| PROJ-1620 | Machine of another person can be stopped by any member | `delivery.routes.ts:101-125`, `delivery.machine-service.ts` (`endStuckAgents`, `drainMachine`, `retireMachine`, `revokeMachine`, `requestMachineCommand`) | The guard asks for the internal key and the module. The services get no caller. | The table of D08. |
| PROJ-1620 | Target machine of a start is not compared with its owner | `delivery.machine-service.ts`, `resolveAvailableTargetMachine`, used by `delivery.commands-service.ts` and `delivery.relaunch-service.ts` | A heavy job or a start can go to the private machine of somebody else. | The first row of D08. |
| PROJ-1621 | Access of another person's worker can be revoked or prolonged | `delivery.routes.ts:919-929`, `delivery.delegation-service.ts` (`revokeDelegationToken`, `refreshDelegationToken`) | Only the Project is checked. | The rule of D01 for the session that holds the token. |

Confirm each one in the code first.

## Current code

- Phase 1 added `mayWriteSession`, `sessionOwner` and `requireSessionWriter`, and a way to read whether a caller is an administrator. It answers a temporary error when Core cannot say.
- `Machine.ownerUserId` is null for old machines. `Machine.visibility` is `private` or `organization`.
- `getActorUserId` also reads a header that a service key sends. Follow what Phase 1 does to find the caller.
- `delegationTokenOwnedByParent` already limits an orchestrator with a delegated credential to its own children.

## Target design

1. One pure function `mayControlMachine(caller, machine, action)` with the table of D08, and one place that reads the caller and answers the refusal. Each route names its action. No route decides by itself.
2. `resolveAvailableTargetMachine` takes the caller. A private machine of somebody else answers `projects/machine-not-found`, as a list that leaves it out does, so its existence is not given away. The automatic choice of a machine leaves it out too.
3. Revoking and prolonging a token go through the writer check of Phase 1 for the Execution that holds it. The daemon that runs the worker, with the token of its machine, and the orchestrator of the worker keep their way.
4. A change by an administrator leaves an event with the name, the owner and the action.
5. Search every other route that takes a machine id, a command id or a token id: `retrieveDaemonCommand`, `open-sessions`, `cleanup-report`, `execution-requests/:key/cancel` and `move`, `accounts/:accountRef/claim`, `keep-alive`, `purge-expired`. List each in the report with its rule. Repair those that D08 covers, and write the others into `findings/`.
6. The fleet page hides or disables a button that the server would refuse, with the reason in the existing words for a disabled action. It changes nothing else.

## Tests to write

| Case | Expected |
| --- | --- |
| Each cell of D08, through HTTP, with owner, administrator, member, worker and a service key without a person | As written there |
| A machine without an owner | Administrators only for control |
| Core cannot say who is an administrator | Temporary refusal, nothing changed |
| A heavy job and a start on the private machine of somebody else | Not found, no command stored |
| A member revokes, and prolongs, the token of another person's worker | Refused, the token works on |
| The daemon and the orchestrator prolong the token of their worker | Yes |
| Retire by an administrator | Done, one event with both names |

## Constraints

- Phase 5 changes how a daemon renews access, and Phase 10 and 12 touch other routes. Add the check and do not move code.
- Rights only get narrower. The daemon, `eight76 fleet` and the jobs of the server keep working.

## Acceptance criteria

- [ ] The report has a table of every route with a machine, command or token id and its rule.
- [ ] A test proves each refusal through HTTP on the old code once.
- [ ] No message gives away the name of a private machine to somebody who may not see it.

## Verification

`pnpm test:api:delivery-db` with PostgreSQL, the `project-access-matrix` test, the changed test files, and the typecheck of `apps/api`, `sdk`, `cli`, `mcp` and the web app.
