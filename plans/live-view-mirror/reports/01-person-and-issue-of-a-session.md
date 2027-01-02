# Report: Person and Issue of a session

## Read first

**Releasing Phase 1 alone, as built, would stop the hooks of every new top-level session.** D06 assumes the tools can stay as they are. They cannot:

- A session gets a person from a verified user session, its launcher, or the private machine whose own token the request carries.
- The CLI hooks and the MCP send none of the first and third at a start (`x-876-machine-token` is sent by the agent service only).
- The hooks then update with `x-876-agent-session` and no launcher header, so each update is answered `403 agent-sessions/no-person`. Their workers get no person either.
- Sessions that exist at the migration keep working, because the migration fills them.

Options:

1. The CLI and the MCP send the machine token at a session start, released before or with this phase. Recommended: it follows D02 as written.
2. Also count the person that a signed service token names. This helps Connect logins only, and the Brief says `getSessionUserId` only.

A machine visible to the organization names no person under either option.

**Security, not changed:** an agent call with `x-actor-user-id` still gets the rights of that person, ahead of the session's own person (`project-access.ts`, `resolveAgentLauncher`). The MCP sends this header. So row two of the table holds for the hooks, not for an MCP call that names the Run's creator.

## Summary

Each session stores its person. Rights, ownership and delegated credentials read it. A launch no longer moves the launcher. The card names the open Issues of D04. A session with a heard process stays running when its Run closes.

## Cause

As the Brief says, plus two things it does not name:

- The sweep `endClosedRunExecutions` and the merge finalize `endRunExecutions` wrote an end on every open session of a closed Run. The display rule alone would not have kept one running.
- A delegated credential took `launchedByUserId` from the creator of the Run, through SQL in `retrieveDelegationGrant`.

## Changes

- Column `person_user_id`, migration `20270102120000_execution_person`, `personOfNewSession`.
- Creation sites that call it: `agent-session.service.ts` (root session, and start), `delivery.execution-service.ts` (direct creation, Brief attempt), `delivery.managed-delegation-service.ts` (launch), `work-handoffs.agent-service.ts` (always none). `delivery.plan-import.ts` and external work go through direct creation.
- Rights: `resolveAgentLauncher`, the delegation grant and its ceiling, access requests for another Project, Run closing. New error `agent-sessions/no-person`.
- A new Run takes the person of the launching session. `rebindParentFrom` and its test are deleted.
- `orchestratorRecord` builds its Issues from its own open Issue, claims and working agents, read in the page statement.
- `endedWithRun` is the one rule for both mappers, repeated in the live SQL and the sweep.

## Own decisions

- Merge finalize also spares a heard process.
- A cloud handoff session still ends with its Run. It has no process.
- Open sessions of a closed Run that are still heard stay findable by native reference and in a machine's open list.
- A person-less session keeps the creator of its Run as a **ceiling** for a delegated credential and its issue. It can only refuse. Removing it would have widened what such a worker may do.
- A Brief attempt that replaces its caller keeps the caller's person.
- Creator of a new Run: verified person, else the session's person, else the named header.
- An orchestrator with no Issue to name shows its current to-do as title (D04).
- The migration does nothing when the column exists. It resolves at most 8 parent levels.
- Files outside the Brief's list: `delivery.{access-service,delegation-service,run-closer,lifecycle,execution-sweep,machine-service,machine-repository,commands-controller,relaunch-service,serializers,run-creator-service}.ts`, `handoff-runtime.ts`, `work-handoffs.agent-service.ts`.

## Where the creator of a Run is still read

| Place | Use |
| --- | --- |
| `project-access.ts` (delegated only), `delivery.delegation-service.ts` | Ceiling for a person-less session |
| `delivery.repository.ts` (`findExecutionPerson`), `agent-session.service.ts` (set when missing), `session-auth.ts` | Provenance of a Run |
| `delivery.run-closer.ts` | Whether the asking person may close that Run |
| `delivery.agent-notifications.ts`, `delivery.report-repository.ts`, `delivery.repository.ts` (event actor) | Notification, report owner, event actor |
| `execution-request.service.ts`, statistics, reports, calendar, home | A person's view of their Runs |
| `issues.repository.ts`, `comments.service.ts`, `discussions.service.ts` | Attribution (see Defects) |

## Checks

| Command | Result |
| --- | --- |
| `tsc --noEmit -p tsconfig.json` in `apps/api` | Passed |
| `vitest run` for `agent-sessions`, `delivery`, `software`, `work-handoffs`, `http` | 2239 passed, 529 skipped |
| Delivery database suite, file list of `vitest.delivery-db.config.ts` | 5 failed, 557 passed. Four fail on the old code too. The fifth (`delivery.worker-auth`) had a worker without a person; fixture fixed, file rerun: 22 passed |
| The same suite on the code before this change | 5 failed, 548 passed |
| `pnpm check:database` | ok, 199 known violations in the baseline |
| `eslint` on changed files | 0 errors, warnings on existing unused names |
| New tests on the old code | All fail, except PROJ-1511 |

- `pnpm test:api:delivery-db` was not run as written: port 55438 on this machine asks for a password. The same files ran against a cluster made for this phase (port 55597, removed afterwards) through a temporary config, also removed. Its database is `delivery_test`, without the phase number the rules ask for.
- The test of the first case fails on the old code with `agent-sessions/not-found` on the update after the launch. The other new database tests fail there too, some already in their setup.
- The PROJ-1511 sequence passes on the old code. The test is kept. A closed standing Run made a second session in that code, which is now covered for a heard process; not confirmed as the cause seen on 2026-12-28.

## Not run

The full repository typecheck and suites, a review with two accounts, the migration on a copy of the live rows, `docs.check` and documentation pages.

## Known limitations

- A person-less worker can no longer reach another Project through an extra capability.
- An orchestrator without an own Issue has no goal on its card, which it took from the worker's Issue before.
- A stopped heartbeat ends a session of a closed Run only after the next sweep writes it.

## Defects noticed

| Where | What is wrong, and what should happen | Who notices | How known |
| --- | --- | --- | --- |
| `project-access.ts`, `resolveAgentLauncher` | A header names whose rights apply. Only a proven person should. | Anyone holding the service key can act as another member | Read, high |
| `comments.service.ts` `agentOwnerUserId`, `discussions.service.ts` near 830 | An agent comment or post is attributed to the creator of the Run. It should be the session's person. | A member whose session runs on another's Run | Read, medium |
| `session-tree.integration.test.ts`, "never keeps a revision when time alone changed the answer" | Fails before and after: one revision, two answers. | Clients that poll with a revision | Ran, not diagnosed |
| `work-handoffs.settlement.integration.test.ts`, "keeps a finished item finished when the agent reports late" | Fails before and after: two rows where one is expected. | Not confirmed; needs a look at the settlement | Ran, not diagnosed |
| `module-state.migration.integration.test.ts` | Both tests refuse any database but their own profile. | Whoever runs the suite elsewhere | Ran, high |
