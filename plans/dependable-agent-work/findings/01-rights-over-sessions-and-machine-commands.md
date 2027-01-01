# Findings of Phase 1

Defects and gaps seen while reading. None of them is repaired here unless it says so. Line numbers are those of this branch. "Read" means that the code was read and nothing was run.

## Urgent

### Any member can command a machine of somebody else

- **Where:** `apps/api/src/modules/delivery/delivery.routes.ts:107-130`, `machineOperator` at line 55.
- **What is wrong:** `drain`, `stuck-agents/end`, `retire`, `revoke` and `commands` of a machine ask for the internal key and the module only. Nothing compares the caller with the owner of the machine, also not for a private machine. Another member can stop agents there or take the machine out of use, and its owner notices only the result.
- **What should happen:** the owner of the machine and an administrator may do this. For a shared machine the owner of the plan has to decide.
- **How it was seen:** read. Sure: `delivery.machine-controller.ts:103-163` hands the service the machine and no caller to compare (`stuck-agents/end` passes the person only to record them).

### Any member with write access to the Project can end or prolong the access of another person's worker

- **Where:** `apps/api/src/modules/delivery/delivery.routes.ts:976-985`, `delivery.delegation-service.ts:638`.
- **What is wrong:** `delegation-tokens/:tokenId/revoke` and `/refresh` check the Project and not whose session holds the token. A teammate who knows the id of a token can revoke it, and that worker loses its access in the middle of its work. The token itself is never given out.
- **What should happen:** the same check as on `executions/:executionId/delegation-tokens`, for the Execution that holds the token. Phase 5 changes the renewal of these tokens, so it is left for that phase.
- **How it was seen:** read. Sure.

## Others

### Harness sessions have no guard of a Project or an owner

- **Where:** `apps/api/src/modules/harness-sessions/harness-session.routes.ts:11-33`.
- **What is wrong:** reading a harness session, completing it and recording its authorization ask for the internal key and the module only. Any member can complete the record of somebody else by its id.
- **What should happen:** the guard of the Project, and the owner for a change.
- **How it was seen:** read. Sure about the routes. Not confirmed: whether the service compares anything. A call with a second account settles it.

### Operation locks show every Project to every member

- **Where:** `apps/api/src/modules/delivery/delivery.locks-routes.ts:10`.
- **What is wrong:** the list of locks is limited to the organization. A member who may not open a Project can see that work is under way there.
- **What should happen:** the list keeps to the Projects the caller may open.
- **How it was seen:** read. Not confirmed: what a lock names. A list call by a member without access settles it.

### The person in a signed service token is not used for rights

- **Where:** `apps/api/src/http/session-auth.ts:52` `getActorUserId`, `apps/api/src/modules/software/project-access.ts` `resolveProjectActor`.
- **What is wrong:** `res.locals.projectsAuth.userId` names the person of a signed token, but both functions read only the session and the `x-actor-user-id` header. Such a call then counts as the service without a person, with access to every Project, and a claim it makes has no owner. Phase 1 reads the signed person where it decides who may change a session, and nowhere else.
- **What should happen:** the signed person counts as the actor everywhere.
- **How it was seen:** read. Not confirmed: whether any credential in use reaches the API this way without the header. The log of one call with a connect credential settles it.

### An owner of the organization is no administrator in one of two lists

- **Where:** `apps/api/src/platform/workspace-membership.ts:77-100` and `apps/api/src/modules/software/project-access.ts:51`.
- **What is wrong:** `isWorkspaceAdmin` accepts `admin`, `super_admin` and `super-admin`. `isOrganizationAdminRole` also accepts `owner` and `superadmin`. Somebody with the role `owner` is an administrator in the web app and not through an agent that names them, so their agent is refused where they are not.
- **What should happen:** one list.
- **How it was seen:** read. Not confirmed: whether Core ever gives the role `owner`. Its list of roles settles it.

### A new session may go under the orchestrator of another person

- **Where:** `apps/api/src/modules/agent-sessions/agent-session.service.ts` `start` and `update` with `parentId`.
- **What is wrong:** a parent needs write access to its Project only. The child then counts as the work of the parent's owner, because `ownerOf` takes the owner of the parent when no claim names one. So the one who started it can be refused on their own child unless it runs on their private machine or holds a claim.
- **What should happen:** not decided in D01. Either the starter is recorded on the session, or a parent of somebody else is refused.
- **How it was seen:** read. Sure about the code, not about how often it happens.

### A session does not record who started it

- **Where:** `apps/api/src/modules/agent-sessions/agent-session.owner.ts:20`.
- **What is wrong:** the owner is worked out from a claim, a parent and a private machine. A session with none of these stays open to every member of its Project (see the report).
- **What should happen:** `start` stores the person who calls.
- **How it was seen:** read. Sure.

### Looking up the commands of a session reads without an index

- **Where:** `apps/api/prisma/schema/daemon-command.prisma:22`.
- **What is wrong:** no index covers `execution_id`. `machinesSentTo` in `agent-session.repository.ts` asks by it, only when a caller is neither the owner nor the private host and sends a machine token or a report. Nobody notices while the table is small.
- **What should happen:** an index on `(tenant_id, execution_id)`. This phase has no migration.
- **How it was seen:** read. Sure.

### Three tests of `cli` fail where git rewrites addresses

- **Where:** `cli/src/knowledge-sync.test.ts`, `cli/src/run-finalize.test.ts`.
- **What is wrong:** they expect `git@github.com:` addresses back. With `url.https://github.com/.insteadOf` in the environment, as on many cloud computers, git returns the https address and the tests fail.
- **What should happen:** the tests clear `GIT_CONFIG_COUNT` and the global configuration.
- **How it was seen:** ran. They fail with the setting and pass without it.

### Three tests with PostgreSQL fail before and after this phase

- **Where:** `apps/api/src/modules/agent-sessions/__tests__/session-tree.integration.test.ts:258`, `live-records.integration.test.ts:411`, `apps/api/src/modules/work-handoffs/__tests__/work-handoffs.settlement.integration.test.ts:332`.
- **What is wrong:** a session keeps its revision while time alone changed the answer, so an agent that asks with that revision hears that nothing changed. The live list of the example is 6007 characters, and the limit is 6000. A finished item that is reported late leaves two rows where the test wants one.
- **What should happen:** the first needs a repair in the revision. For the other two, somebody has to say whether the code or the test is right.
- **How it was seen:** ran, with the same three failures on `feature/dependable-agent-work` without this phase. The causes were not looked for.
