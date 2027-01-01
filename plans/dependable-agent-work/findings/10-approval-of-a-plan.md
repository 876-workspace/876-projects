# Findings of Phase 10: approval of a plan

Noticed while working, not repaired.

## A Run-start notice about Decisions is sent once for each Run and recipient

- `apps/api/src/modules/delivery/delivery.status-cascade.ts`, `unapprovedDecisionsDedupeKey` (the same key shape as the notice it replaces).
- The key holds the Run and the recipient only. Decisions that are added after that notice was read send no new one, so an orchestrator is not told about them at a later start.
- Wanted: the key also changes with the set of Decisions, or the notice is reopened.
- Read, not run. Sure about the key; not checked whether another notice covers the case.

## The calling session of a worker can resolve to its parent

- `cli/src/daemon/commands.ts`, `resolveCallingExecutionId`.
- `PROJECTS_PARENT_EXECUTION_ID` wins over the session's own `PROJECTS_EXECUTION_ID`. A command that means "my session" then names the parent when both are set.
- `plans approve` refuses such a shell before it asks. Other commands that use the function were not checked.
- Read, not run. Not confirmed as a defect: it would be settled by listing which launches set the variable and what each caller means.

## The stored owner of a session can come from a header

- `apps/api/src/modules/issue-claims/issue-claim.api.ts` and `apps/api/src/modules/agent-sessions/agent-session.controller.ts`, through `getActorUserId`.
- `ownerUserId` of an Issue claim can be the value of `x-actor-user-id` on a service credential. A chat approval rests on that stored owner, as its Brief asks.
- A holder of the service credential can so name any person as the owner of a session. The approval still needs that person's right to edit the Plan.
- Wanted: the owner of a claim comes from a proven identity, or records say that it was only stated.
- Read, not run. Sure about the header; how far the service credential is spread was not checked.

## Sub-agents of one chat cannot be told from their orchestrator

- `apps/api/src/modules/delivery/delivery.plan-approval.ts`, `chatApprover`.
- A sub-agent that shares the MCP connection and credential of its orchestrator sends the session of the orchestrator. The server records it as the orchestrator. D01 states the same limit for sessions.
- Read, not run.

## A launch prompt does not carry the approval line

- `cli/src/daemon/launch/worker-prompt.ts`.
- The Brief of this phase says that the launch instructions carry the line. The prompt tells the worker to call `projects_context`, and the line is there. The prompt text itself was not changed: the file is outside the scope.
- Read, not run.

## The database suites accept one fixed address

- `apps/api/vitest.delivery-db.config.ts` and `vitest.plans-db.config.ts` refuse any database other than port 55438 and the names `delivery_test` and `plans_test`.
- The rule for workers asks for a database of their own, with the phase number in the name. Both cannot hold, so this phase ran the suites through a temporary config.
- Run.

## Three database tests fail without this change

Run against PostgreSQL 18, on a clean copy of `HEAD` (d3a7a79a8) and with the change. Both fail the same way.

- `apps/api/src/modules/agent-sessions/__tests__/live-records.integration.test.ts`, "answers level 1 of the example within its size": 6007 characters against a limit of 6000.
- `apps/api/src/modules/agent-sessions/__tests__/session-tree.integration.test.ts`, "never keeps a revision when time alone changed the answer": the answer loses `activity` with time while the revision stays. A reader that holds the revision keeps stale activity. The cause was not looked for.
- `apps/api/src/modules/work-handoffs/__tests__/work-handoffs.settlement.integration.test.ts`, "keeps a finished item finished when the agent reports late": two reports where one is expected. The cause was not looked for.
- Wanted: each is looked at. The delivery database suite cannot pass until then.

## A report backfill test times out on a loaded machine

- `apps/api/src/modules/delivery/__tests__/delivery.reports.integration.test.ts`, "backfills reports idempotently": over 30 seconds once, while other workers ran on the machine. It passed alone.
- Run.
