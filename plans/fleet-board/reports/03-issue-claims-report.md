# Report: Issue claims (brief 03)

Status: built and tested. Typecheck of `apps/api` and `sdk` could not complete (out of memory, see Checks). Nothing committed, no migration applied.

## What was built
Earlier workers' partial changes were reviewed and kept; this pass added the one missing test (`moveForClaim` creating a started state) and ran the checks.

- **Claim record**: new table `IssueClaim` (`apps/api/prisma/schema/issue-claim.prisma`). No existing resource fits: `Execution.assignedIssueId` has no scope, machine, previous state or release reason and stays set after the work ends; `OperationLock` is keyed by an opaque scope string, not an Issue and its previous state. Holds Issue, execution (session), parent execution, run, harness, account label, machine, scope paths, repository, branch, previous status/state, started status, start, heartbeat, release time and reason. Relations added in `delivery.prisma`, `issue.prisma`, `tenant.prisma`; id prefix `iclm_` in `apps/api/src/platform/ids.ts`.
- **Claim on start**: `claimIssue` in `apps/api/src/modules/issue-claims/issue-claim.service.ts` runs in the caller's transaction, under per-Issue and per-repository-branch advisory locks (exactly one concurrent claim wins). Wired into session start (`agent-session.service.ts`, `start`, only when an `issueKey` is given), brief attach (`delivery.execution-service.ts`, `joinBriefAttempt`, via `afterAttach`/`afterCreate`) and managed delegation (`delivery.managed-delegation-service.ts`, `createDelegation`, via `afterCreate`). Hooks added in `delivery.repository.ts`.
- **Status move**: `moveForClaim` in `apps/api/src/modules/issues/issues.service.ts`. Creates an `In progress` started-category state when the workflow has none, then moves through the existing `advanceForDelivery`, so history and the never-backwards rule stay in one place. Records the previous state on the claim; joiners don't move the Issue.
- **Conflicts**: `ISSUE_CLAIMED` (live claim of a different Run, names holder session, harness, machine, age) and `SCOPE_CONFLICT` (overlapping scope on the same repository and branch; no scope overlaps nothing; a worker never conflicts with its own ancestors). Both 409, in `apps/api/src/http/errors.ts`. `join: true` overrides the Issue conflict; the same Run needs no join. Scope overlap is in `issue-claim.scope.ts`.
- **Release**: `releaseForExecutions` on session end (status left to the report-driven lifecycle). `releaseLapsed` runs inside the existing session `reconcile` paths (`retrieve` and `list` in `agent-session.service.ts`): no heartbeat for 15 minutes plus ended session or dead runtime process releases as `lapsed` and restores the previous state only if the Issue is still in the state the claim set and no other live claim holds it (`restoreAfterLapsedClaim`). Heartbeat is the session's own; no new timer.
- **Reads**: single Issue read includes live `claims`; `claimed=true|false` on the issue list and count (`issues.schemas.ts`, `issues.repository.ts`, `issues.service.ts`); project claim list `GET /v1/organizations/:org/delivery/issue-claims?projectId=` returning one line per claim (`issue-claim.list.ts`, `issue-claim.reads.ts`, controller and route in `agent-sessions`), limited to readable projects.
- **SDK**: `sdk/src/types/issue-claims.ts` (claim, claim line, error codes), `claims` on the Issue type, `claimed` list param, `agentSessions.claims(...)`, start/delegation inputs (`accountLabel`, `scope`, `repository`, `branch`, `join`, `machineId`).
- **CLI**: `--join` on `eight76 delegate` and `eight76 run`; machine, repository and branch sent via `cli/src/claim-context.ts`; `ISSUE_CLAIMED`/`SCOPE_CONFLICT` print the holder and exit non-zero. No `cli/src/integration/*` edits.

## Migration
`apps/api/prisma/migrations/20261130010000_issue_claims/migration.sql` (additive: one table, three indexes, three foreign keys). Not applied anywhere.

## Checks
All through `eight76 heavy`, one at a time, `NODE_OPTIONS=--max-old-space-size=2048`.
- `npx prisma validate` in `apps/api` (with placeholder database URLs): schema valid.
- `npx tsc --noEmit` in `apps/api`: **killed, JavaScript heap out of memory at 2 GB. Not retried.** Not verified.
- `npx tsc --noEmit` in `sdk`: **killed, heap out of memory at 2 GB. Not retried.** Not verified.
- `npx tsc --noEmit` in `cli`: finished, 9 errors, none in files this brief changed (`daemon/delegations.test.ts`, `daemon/engine.ts`, `daemon/proc-scan.ts`, `daemon/root-sandbox.test.ts`, `integration/hook-lineage.test.ts`).
- `npx vitest run --config vitest.config.ts --maxWorkers=1 src/modules/issue-claims src/modules/agent-sessions/agent-session.service.test.ts src/modules/issues/__tests__/issue-transitions.test.ts` in `apps/api`: 5 files, 135 tests passed. Covers claim, status move, created started state (new in `issue-transitions.test.ts`), `ISSUE_CLAIMED`, `join`, `SCOPE_CONFLICT` overlap and no overlap, release on end, lapse with state restore, two concurrent claims, and project-read permissions.
- `src/modules/delivery/__tests__/delivery.managed-delegation-service.test.ts`: 29 passed.
- Not run: SDK and CLI vitest files (no test files changed there).

## Digest line
Add the `GET .../delivery/issue-claims` result (`sdk agentSessions.claims`, each with a ready `line`) to the context digest in `mcp/src/gateway/context.ts` after the other branch merges. Print it as a "Live claims" section, one line per claim.

## Left for the orchestrator
- Run the API and SDK typechecks on a host with more memory (they need more than 2 GB); fix whatever they report.
- Review the full diff, including the claim hooks in `delivery.repository.ts`.
- `releaseLapsed` swallows a restore failure with a warning; inside one Postgres transaction a failed statement would abort it, so review that catch.
- Apply the migration only at deploy time.
- Rebuild `eight76` (reports its build is stale).
