# Person and Issue of a session

Issues: PROJ-1710, PROJ-1803, PROJ-1809, PROJ-1511. Report: `reports/01-person-and-issue-of-a-session.md`. Follow D02 and D04.

## Objective

A session keeps its rights, its Issue and its state whatever it launches and whatever happens to a Run.

## Scope

- `apps/api/src/modules/agent-sessions`
- `apps/api/src/modules/delivery`: `delivery.managed-delegation-service.ts`, `delivery.repository.ts`, `delivery.controller.ts`, `delivery.run-creator-service.ts`, `delivery.execution-service.ts`, `delivery.plan-import.ts`
- `apps/api/src/modules/software/project-access.ts`
- `apps/api/src/http/session-auth.ts`, `apps/api/src/http/errors.ts`
- `apps/api/prisma`: one migration

## Current code

- `project-access.ts:483`, `resolveAgentLauncher`: without a launcher in the request, the person is `execution.run.createdByUserId`. Null answers `deniedLauncher()`, and every guarded route then says `agent-sessions/not-found` or `projects/project-not-found`.
- `session-auth.ts:61-77`, `resolveRunCreatorUserId`: knows a verified person, the header `x-actor-user-id` and a delegated worker. For the key of a machine it answers null and does not look at `x-876-agent-session`.
- `delivery.managed-delegation-service.ts:964-970` sets the creator only when it has one. Lines 994 to 1100 then move the launching session to `targetRun`, release its claims and claim the worker's Issue for it. Unlike `agent-session.service.ts:2873` they do not call `moveRuntimeProject`.
- `agent-session.owner.ts:28`, `ownerOf`: claim, parent, private machine. Its comment says why the creator of a Run does not count.
- `live-record.mapper.ts:74`, `liveState`, `agent-session.mapper.ts:650`, `sessionPresence`, and the SQL `CASE` in `agentSummaries` of `live-record.repository.ts` end a session with its Run.
- `agent-session.service.ts:2064` to `2110` decides if a start with an Issue moves the session that the hooks made. PROJ-1511 saw a second session instead.

## Target design

1. **Column.** `Execution.personUserId String? @map("person_user_id")`, index `[tenantId, personUserId]`. The migration fills open and ended rows in this order: `owner_user_id` of a live or last claim, the parent's person (repeat for the depth of the tree, at most 8), `owner_user_id` of the bound machine when it is private, `created_by_user_id` of the Run. `LOCAL_OPERATOR_USER_ID` counts as nobody, as in `person()`.
2. **One function** `personOfNewSession` in `agent-session.owner.ts`:

   ```ts
   export async function personOfNewSession(input: {
     verifiedUserId: string | null      // getSessionUserId only, never a header
     parentPersonUserId: string | null  // launching or parent session
     privateMachineOwnerUserId: string | null // only with the machine's own token
   }): Promise<string | null>
   ```

   The first that is not null wins. Call it in each place that creates an Execution. Find them with `git grep -n "execution.create\|createExecution"` and list them in the report.
3. **Rights.** `resolveAgentLauncher` reads `personUserId` of the execution in place of `run.createdByUserId`. Null stays denied, with the new error `agent-sessions/no-person` ("This session names no person, so it has no access to Projects.") for a caller whose own session has none. A caller without read access to a session of somebody else still gets "not found".
4. **Ownership.** `ownerOf` reads `personUserId` first and keeps its other sources for a null.
5. **Runs.** A launch gives a new Run the person of the launching session as creator. So does `plans import` (`delivery.plan-import.ts:2480`), which on 2027-01-02 made the Run of this plan without one. `setOpenRunCreatorIfMissing` stays for other readers of that column. The migration also fills open Runs without a creator from the sessions on them.
6. **No move at a launch.** Delete lines 994 to 1115 of `delivery.managed-delegation-service.ts` (`rebindParentFrom` and what follows from it) and their tests. A worker on another Run stays under its parent, which the tree already allows through `parentExecutionId`.
7. **Issues of a card.** `orchestratorRecord` in `live-record.mapper.ts` builds `issues` and `issue_keys` by D04: own open Issue, open Issues it claims, open Issues of its running or queued agents, without repeats, at most `ISSUE_LIMIT`. Read them in the statement that loads the page, not one by one. `ownIssue` of an agent without an assigned Issue leaves out a closed Issue.
8. **State.** A session with a binding whose heartbeat is younger than `AGENT_PROCESS_STALE_MS` and no end of its own is running, also in a closed Run. Without one, a closed Run ends it as today. Put the rule in one function for both mappers and in the SQL.
9. **Start with an Issue.** A start from a native reference that has an open session on the standing Issue moves that session. Write the failing case of PROJ-1511 as a test first. If it does not fail on the present code, say so in the report and keep the test.

## Who may do what after the change

| Caller | Record | Before | After |
| --- | --- | --- | --- |
| Session on a Run without a creator | Its own Project | Denied | Rights of its person |
| Session of member B on a Run that member A created | A Project only A may open | Allowed | Denied |
| Session without a person | Any Project | Denied | Denied, with its own error |
| Worker with a delegated credential | Its Run's Project | Allowed | The same |
| Key of a machine for everybody, no parent | Any Project | Creator of the Run | No person, denied |

## Tests to write

| Case | Expected |
| --- | --- |
| Orchestrator without an Issue launches a worker on an Issue without a Run, with the key of a machine, then updates its to-dos | Saved. Its Run and Issue did not change. The new Run has its person |
| `plans import` from a session, with the key of a machine | The new Run has the person of that session |
| Rows two and three of the table above | As written |
| The header `x-actor-user-id` at the start of a session | Not stored as its person |
| Run closes, process heard from a minute ago, and 20 minutes ago | Running, and ended, in the mapper and in SQL |
| Orchestrator with a closed own Issue, two claims and a worker | The claims, then the worker's Issue |
| Migration on rows with a claim, a parent only, a private machine only, a Run only, nothing | The person of each, and null |

## Constraints

- No right gets wider than the table says. Row two is meant to get narrower.
- Keep the order of locks in `agent-session.service.ts`.
- Do not change claims or `projects_session` beyond step 9.

## Acceptance criteria

- [ ] `git grep -n "run.createdByUserId\|run: { select: { createdByUserId"` finds no use that decides a right of a session. The report lists the others and what they are for.
- [ ] `git grep -n "rebindParentFrom"` finds nothing.
- [ ] The database test of the first case fails on `main` and passes here.
- [ ] A second run of the migration changes nothing.

## Verification

The tests of `agent-sessions`, `delivery` and `software/project-access`, `pnpm test:api:delivery-db` with PostgreSQL, `pnpm check:database`, and the typecheck of `apps/api`.
