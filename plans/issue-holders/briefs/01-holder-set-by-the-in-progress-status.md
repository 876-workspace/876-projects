# Holder set by the In progress status

Issue: PROJ-1508. Report: `reports/01-holder-set-by-the-in-progress-status.md`

## Objective

A session that sets an Issue In progress holds it. Another session is refused, unless it joins.

## Scope

- `apps/api/src/modules/issue-claims/` except `issue-claim.defect.ts` and `issue-claim.pathcheck.ts`
- `apps/api/src/modules/issues/issues.service.ts`: only the exported `update`
- `apps/api/src/modules/execution-requests/execution-request.service.ts`: only the check near line 877
- `apps/api/src/http/errors.ts`: only the text of `ISSUE_CLAIMED`

## Current code

- `claimIssue(tx, request)` locks the Issue, refuses a hold of another Run, moves the Issue to In progress with `moveForClaim` and writes the row. It is safe to call twice for the same session: `own` answers.
- `update()` in `issues.service.ts` calls `updateWithoutOutbound` and returns its result. `context.sessionId` is the session that makes the change, and starts with `agex_`. For a person it is undefined.
- `moveForClaim` and the delivery code call `updateWithoutOutbound` or the transition functions, never `update()`. So a hold made in `update()` cannot call itself again.
- `claimRefusalsEnabled()` turns off both refusals: `ISSUE_CLAIMED` and `SCOPE_CONFLICT`.
- `issue-claims` imports from `issues`. A static import the other way would be a circle.

## Requirements

1. **Hold on the status.** In `update()`, when there is a session and the body moves the Issue to the workflow state that `moveForClaim` uses for In progress, do both in one transaction, in this order:
   a. read the execution of the session (`runId`, `parentExecutionId`, `harnessKey`, `machineId`) and the Issue (`id`, `projectId`),
   b. call `claimIssue`, loaded with `await import('../issue-claims/index.js')` inside the function,
   c. call `updateWithoutOutbound` with the same transaction, so the other fields of the body are saved too.
   When (c) answers an error, or `claimIssue` throws, nothing is saved. Turn a thrown `ClaimRefusedError` into the answer with `claimRefusal`. A session whose execution does not exist or has ended updates the Issue without a hold, as today.
2. **Refusals.** `ISSUE_CLAIMED` is always checked. Only `SCOPE_CONFLICT` still asks `claimRefusalsEnabled()`. Do the same in `execution-request.service.ts`. Correct the comment in `issue-claim.enforcement.ts`.
3. **Family.** A hold of an ancestor or a descendant session never refuses, also when its Run is another one. Example: an orchestrator launches a worker on an Issue and then sets that Issue In progress itself. Use `isAncestor` in both directions.
4. **End of the hold.** In `update()`, when the Issue moves from a state of category `started` to one of another category, release every open hold of the Issue in the same transaction, with `releaseReason: 'issue-moved'`. This is for people and sessions alike.
5. **Clean-up.** `releaseLapsed` also releases open holds of Issues whose workflow state has category `completed` or `canceled`, whatever their heartbeat, with reason `issue-moved`. It restores no status for them.
6. **Text** of `ISSUE_CLAIMED`: "This Issue is already in progress, held by {holder}. Pick other work, or pass join: true when it is the same delivery, a review or a fix." Keep the code and its parameters.

Keep the names of functions, tables, routes and codes. No migration.

## Tests to write

In the existing test files of `issue-claims` and `issues`:

| Case | Expected |
| --- | --- |
| A session sets In progress | One hold with this session. The title in the same body is saved |
| A session of another Run sets it too | `ISSUE_CLAIMED`, the status and the title are unchanged |
| The parent of the holder sets it | Accepted, no refusal |
| A person sets In progress | No hold |
| The held Issue is set to Done | The hold is released with `issue-moved` |
| A hold without heartbeat on a Done Issue | `releaseLapsed` releases it and the Issue stays Done |
| The switch is `off` and another session holds the Issue | Still refused. Overlapping paths are not refused |

## Verification

`pnpm --filter @876/projects-api exec vitest run src/modules/issue-claims src/modules/issues src/modules/execution-requests --maxWorkers=2`, then the typecheck of the API with `NODE_OPTIONS=--max-old-space-size=6144`. Read `plans/agent-tool-defects/guidance/worker-rules.md` first.
