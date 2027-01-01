# Findings of Phase 1

Defects and gaps seen while reading. None of them is repaired here unless it says so. Line numbers are those of this branch. "Read" means that the code was read and nothing was run.

The repository is public. Entries about rights name the place and what should hold, and no more.

## Urgent

Both are planned for Phase 14, which has its own Brief.

### Rights over machines (PROJ-1620)

- **Where:** the operator routes of a machine in `apps/api/src/modules/delivery/delivery.routes.ts`.
- **What should happen:** D08 says who may control a machine, and these routes should ask for it.
- **How it was seen:** read. Sure.

### Rights over the access of a worker (PROJ-1621)

- **Where:** the routes of an existing delegation token in the same file, `delivery.delegation-service.ts`.
- **What should happen:** the same check as where such a token is made, for the Execution that holds it.
- **How it was seen:** read. Sure.

## Others

### Harness sessions ask for less than agent sessions

- **Where:** `apps/api/src/modules/harness-sessions/harness-session.routes.ts`.
- **What should happen:** the guard of the Project, and the check of the owner for a change.
- **How it was seen:** read. Sure about the routes. Not confirmed: whether the service compares anything. A call with a second account settles it.

### The list of operation locks is not limited to the reader's Projects

- **Where:** `apps/api/src/modules/delivery/delivery.locks-routes.ts`.
- **What should happen:** it keeps to the Projects the caller may open.
- **How it was seen:** read. Not confirmed: what a lock names. A list call by a member without access settles it.

### Two other ways to put an Execution under a parent

- **Where:** the routes that create an Execution in a Run and join an attempt of a Brief, `apps/api/src/modules/delivery/delivery.routes.ts`.
- **What should happen:** the owner of the plan decides whether they ask for the parent as `start` and `update` do now. A machine that starts a planned worker uses them, so they were left as they are.
- **How it was seen:** read. Sure.

### The person in a signed service token counts in one place only

- **Where:** `getActorUserId` in `apps/api/src/http/session-auth.ts` and `resolveProjectActor` in `apps/api/src/modules/software/project-access.ts`.
- **What should happen:** both read the person that a signed token names. Phase 1 does so only where it decides who may change a session.
- **How it was seen:** read. Not confirmed: whether any credential in use reaches the API this way. The log of one call settles it.

### An owner of the organization is no administrator in one of two lists

- **Where:** `apps/api/src/platform/workspace-membership.ts:77-100` and `apps/api/src/modules/software/project-access.ts:51`.
- **What is wrong:** `isWorkspaceAdmin` accepts `admin`, `super_admin` and `super-admin`. `isOrganizationAdminRole` also accepts `owner` and `superadmin`. Somebody with the role `owner` is an administrator in the web app and not through an agent that names them, so their agent is refused where they are not.
- **What should happen:** one list.
- **How it was seen:** read. Not confirmed: whether Core ever gives the role `owner`. Its list of roles settles it.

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

### Two tests of the daemon depend on the speed of the computer

- **Where:** `cli/src/daemon/engine.test.ts`, "report ready": "files the configured report as an ended-early handoff" and "preserves a real crash while still filing the worker report".
- **What is wrong:** they fail now and then when other work runs beside them.
- **What should happen:** the tests wait for the report instead of a fixed time. Not confirmed: that timing is the whole cause.
- **How it was seen:** ran six times on the code before this phase. They failed in five of the six.
