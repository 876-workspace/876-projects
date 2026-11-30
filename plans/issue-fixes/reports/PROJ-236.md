# PROJ-236 report: granted capabilities and project scope for headless workers

## Outcome
Partial. The worker credential and MCP policy now honour launcher grants, and workers holding them reach every project the launcher can reach. The `eight76 run --grant` to cross-project update path is covered in two halves (API authorization, MCP policy), not as one end-to-end test.

## Work performed
- Traced `--grant` from `cli/src/cli.ts` and `cli/src/daemon/run-command.ts` through `delegations.ts` to `additionalCapabilities` in `issueDelegationToken`. The token already carries the grants (clamped to the creator's union), so I changed nothing there.
- API: `apps/api/src/modules/delivery/delivery.worker-authorization.ts`.
- MCP: `mcp/src/authorization.ts`, `mcp/src/tool-authorization.ts`.

## How it works now
- A credential holding any capability outside its role set, with a `launchedByUserId`, gets cross-project reach. Each target project is checked against `evaluateLauncherProjectCeiling` (read for GET/HEAD, write otherwise), live and cached per request. Plain workers, and credentials with no launcher, keep Run-project scope.
- This applies to issue read and write, comments, `GET /issues`, goals, docs, software and plan routes (via `matchesGrantedProject`), `POST /issues` and sub-issues. A write to an issue outside the Run project is refused when the launcher lacks write access there.
- Status transitions skip the assigned-issue rule when `issue.transition` is granted; the API's `canWriteIssue` now uses the cross-project reach for that case.
- MCP: `toolPolicyDenial` ignores `roles` narrowing (for example the orchestrator-only initiative tools) when the credential holds the tool's capability beyond its role set. `requireWriteCapability` skips run and issue resource scoping for a credential holding a beyond-role grant. The API stays the boundary.

## Verification
- `eight76 heavy --class test` in `apps/api`: `delivery.worker-granted-scope.test.ts` (new) and `delivery.worker-session-authorization.test.ts`: passed (observed).
- `delivery.agent-authority-inheritance.test.ts`: 3 failed with `prisma.projectMember.findMany is not a function`, in the issuance path I did not change. I did not run it against the base commit, so whether it failed before my changes is not confirmed.
- `mcp`: `tool-authorization`, `authorization` and `tool-policy` tests: 36 passed (observed). One new test.
- `tsc --noEmit` in `mcp`: errors only in files I did not touch (`cli/src/daemon/engine.ts`, `proc-scan.ts`, `agent-session-tools.ts`, `delegation-access-tools.test.ts`). No errors in the changed files.

## Not done
- No single test drives `eight76 run --grant` through to a cross-project update. `launchedByUserId` comes from `run.createdByUserId`. If a headless Run has no creating user, a granted worker gets no cross-project reach. I did not confirm whether the Run in the reported failure had a creator, which may be the root cause there.
- No live run on a real daemon.
- `docs.check` not run.
