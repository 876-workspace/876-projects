# PROJ-236b: eight76 run --grant and the Run creator

## Outcome
Partly done. Requirement 2 is fixed and tested. For requirement 1 I found no code path that drops `--grant`, and a test now proves the stored token carries the grants. Requirements 3 and 4 are not done.

## Work performed
- Traced `--grant` from `parseRunArgs`, through `runDelegated`, `delegation.start` (SDK protocol, daemon `index.ts`), `startDelegation` and `LaunchProjectsClient.issueDelegationToken`, to the SDK `delegation.issue`, the API body schema and `delegation-service.issueDelegationToken`. Every hop forwards `additionalCapabilities`, and the service stores `[...roleCapabilities, ...additional]`.
- Found the cause of the NULL `created_by_user_id`: `ensureActiveRunForSession` in `agent-sessions/agent-session.service.ts` hard-coded `createdByUserId: null`. `eight76 run` opens its parent session through `agentSessions.start`, so the Run (the standing INV Run) had no creator. #229 keys cross-project reach on that creator, so it never applied.

## Changes
- `apps/api/src/modules/agent-sessions/agent-session.controller.ts`: `start` passes `getActorUserId(req, res)` (the signed-in user, or the attested `x-actor-user-id` of a service credential).
- `apps/api/src/modules/agent-sessions/agent-session.service.ts`: `start(…, actorUserId)` is threaded through `resolveRootRun`, `createRootSessionFromContext` and `ensureActiveRunForSession`, which now creates the Run with that user.
- Tests: `agent-session.service.test.ts` (the Run is created with the launching user) and `delivery.agent-authority-inheritance.test.ts` (the stored `createDelegationToken` row has `scopeRole` worker and the granted `capabilities`).

## Verification
- `eight76 heavy --class test -- pnpm exec vitest run <3 files> --maxWorkers=1` (in `apps/api`): 89 passed, 3 failed. Observed.
- The 3 failures are in `delivery.agent-authority-inheritance.test.ts` (`prisma.projectMember.findMany is not a function`, from a missing mock in project-access). My new test in that file passes. I did not confirm they also fail on a clean tree, because I may not stash.

## Not done
- Requirement 1 root cause: the live token had NULL capabilities, yet the code at HEAD stores them. The likely cause is the deployed daemon or API running a build older than the CLI (the evidence came from the live rc.5 runtime). Check the deployed API's build and rebuild the local daemon; I could not verify this.
- Requirement 3 (fallback when no launcher identity resolves): not implemented. The claim `launchedByUserId` comes from `run.createdByUserId`, so with no creator there is nothing to fall back to. It needs a decision on where the fallback identity comes from.
- Requirement 4 (Codex sibling-repo access, `--add-dir`): not investigated or documented.
- Runs that already exist with a NULL creator are not backfilled. An existing open Run is reused unchanged.
