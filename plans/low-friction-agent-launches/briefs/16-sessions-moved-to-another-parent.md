# Sessions moved to another parent

## Objective

A session can move under an orchestrator that works in another project, and every surface shows its new parent.

## Scope

- `apps/api/src/modules/agent-sessions/agent-session.service.ts`, `apps/api/src/modules/execution-requests/`, `apps/api/src/modules/delivery/delivery.managed-delegation-service.ts`
- `cli/src/daemon/engine.ts`, `reparent-command.ts`
- The tests beside these files

This phase starts after Phase 1 is merged, because Phase 1 brings `moveLineage`, `launchedBy` and `eight76 reparent --root`.

## Requirements

### 1. Parent in another project

One delivery often covers two projects. `reparent` in `agent-session.service.ts` refuses a parent whose Run is in another project (`parent.run.projectId !== row.run.projectId`).

- A session may move under a live session of another project in the same organization when the caller may manage sessions in both projects. Without access to one of them, the answer is the same as for a session that does not exist, so it reveals nothing.
- Only the lineage moves. The worker keeps its Run, Issue, project and claims.
- A launch with `--parent` across projects follows the same rule. Check `createDelegation`, the depth limit, cancel, `eight76 children` and the notices for places that assume one project.
- A person who can read only the worker's project sees that a parent exists, without its title. Pull request 574 does this for `launchedBy`; use the same function.

### 2. The board follows a changed parent

- The board shows the parent that the API has now. In `cli/src/daemon/engine.ts` a known entry takes over `parentExecutionId` only when it had none, so after a move the daemon goes on sending the old parent. Take over a changed parent from the server, also when it becomes empty, and update the parent on the open execution request in the same transaction as the move in the API. Test a worker that is moved while it runs and while it is queued.

## Constraints

- Do not commit, push, stash, switch branches or start agents. The orchestrator commits after a review.
- No compatibility paths, second lists or version fields.
- Follow the testing rules in `.agents/rules/code`. Write only tests that catch a realistic mistake, and never weaken one to make it pass.
- Claude Duet builds Phases 1 to 12 at the same time, and changes some of the same files. Keep each change small and local, and do not reformat or move other code.

## Out of scope

Moving a session to another Run or Issue.

## Verification

- `vitest run` on every test file you change and the existing tests of every file you change. Run packages that do not depend on each other at the same time.
- Typecheck of each package you touch, with `NODE_OPTIONS=--max-old-space-size=4096`.
- New tests: a move with access to both projects and to only one; a worker that is moved while it runs and while it is queued.

## Deliverables

The code, the tests and `plans/low-friction-agent-launches/reports/16-sessions-moved-to-another-parent.md`, with Summary, Changes, Changed files, Verification, Deviations and Known limitations.
