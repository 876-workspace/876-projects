# Issue holder set by the In progress status

Result: completed, with the limitations below. Issue: PROJ-1508. Not committed.

## Summary

A session that sets an Issue to the started state `moveForClaim` uses for In progress now holds the Issue in the same transaction as the update. Another session on another Run is refused with `ISSUE_CLAIMED` unless it joins; ancestors and descendants of the holder never refuse, including across Runs. `ISSUE_CLAIMED` is always enforced, while only `SCOPE_CONFLICT` follows `ISSUE_CLAIMS_ENFORCEMENT`. Leaving a started state releases every open hold with `issue-moved`, and `releaseLapsed` releases holds on completed or canceled Issues with the same reason without restoring status.

## Changes

- `apps/api/src/modules/issue-claims/issue-claim.service.ts`
  - `claimIssue`: refuses a foreign live hold on another Run with `ISSUE_CLAIMED` regardless of the enforcement switch, and gates only `SCOPE_CONFLICT` on `claimRefusalsEnabled()`. `sameExecutionFamily` uses `isAncestor` in both directions so a parent or child session never refuses another's hold, even across Runs. Same-Run sharing is unchanged.
  - `releaseLapsed`: selects open holds whose Issue workflow state category is `completed` or `canceled` regardless of heartbeat, releases them with `releaseReason: 'issue-moved'`, and restores no status.
- `apps/api/src/modules/issue-claims/issue-claim.enforcement.ts`: the comment now states that only `SCOPE_CONFLICT` stops when enforcement is `off` and `ISSUE_CLAIMED` always applies.
- `apps/api/src/modules/issues/issues.service.ts` (inside exported `update` only): reads the session execution and Issue inside one transaction. When the requested status is the started state `moveForClaim` selects (project `startedStateId` preference, otherwise lowest-position active started state, with organization fallback), it calls `claimIssue` through `await import('../issue-claims/index.js')` and then `updateWithoutOutbound` with the same transaction, so the rest of the body is saved. Any update error or thrown `ClaimRefusedError` rolls back the claim and update; `ClaimRefusedError` is mapped with `claimRefusal`. A missing or ended execution updates without a hold. Every open hold is released with `releaseReason: 'issue-moved'` in the same transaction when the Issue moves from category `started` to another category, for people and sessions, including Team transfers that remap status out of `started`. Pre-update revision, automatic-close and `beforeLockedMutation` checks and post-commit goal cascade, handoff settlement and Run closing are preserved when the wrapper owns the transaction. External transactions use a savepoint.
- `apps/api/src/modules/execution-requests/execution-request.service.ts` (`serverGates`): removed the enforcement-off early return; `ISSUE_CLAIMED` blocks in every mode and only `SCOPE_CONFLICT` checks `claimRefusalsEnabled()`.
- `apps/api/src/http/errors.ts`: `ISSUE_CLAIMED` text is now "This Issue is already in progress, held by {holder}. Pick other work, or pass join: true when it is the same delivery, a review or a fix."
- Tests: `issue-claim.service.test.ts` covers unconditional `ISSUE_CLAIMED` with the switch off, the exact new message, parent and child holds across Runs, and `releaseLapsed` for a completed Issue without restoring. `issues.test.ts` covers a session setting In progress (hold plus title saved), a second Run refused before status or title changes, the holder's parent accepted, a person making no hold, Done and Team-transfer moves releasing holds with `issue-moved`. `execution-request.service.test.ts` and `issues.auto-assignee.test.ts` expectations and transaction mocks were updated for the new behavior.

## How it works now

`update()` opens one transaction when the body changes status or a Team (which can remap status). Inside it, the Issue is locked and the session execution is read. When the requested status is the started state `moveForClaim` selects for the Issue's workflow, `update()` calls `claimIssue` and then `updateWithoutOutbound` in that transaction. `claimIssue` serializes on the Issue, refuses a foreign live hold on another Run with `ISSUE_CLAIMED` unless `join` is set or the sessions are in the same Run or ancestor/descendant family, moves the Issue to In progress for the first live hold, and writes the `IssueClaim` row with the Run, execution, harness and machine. If the update returns an error or the claim is refused, the transaction (or savepoint for a caller-supplied transaction) rolls back both. Missing or ended executions skip the claim and still update the Issue.

`SCOPE_CONFLICT` still follows `ISSUE_CLAIMS_ENFORCEMENT`; `ISSUE_CLAIMED` does not. When the Issue leaves a `started` category for any other category, the same transaction marks every open hold released with `releaseReason: 'issue-moved'`, for people and sessions alike. The periodic `releaseLapsed` cleanup also selects open holds whose Issue is `completed` or `canceled`, releases them with `issue-moved` regardless of heartbeat, and does not restore the Issue status. `serverGates` now blocks requests with `ISSUE_CLAIMED` in every enforcement mode and applies the switch only to path conflicts.

## Changed files

- `apps/api/src/modules/issue-claims/issue-claim.service.ts`
- `apps/api/src/modules/issue-claims/issue-claim.enforcement.ts`
- `apps/api/src/modules/issues/issues.service.ts`
- `apps/api/src/modules/execution-requests/execution-request.service.ts`
- `apps/api/src/http/errors.ts`
- `apps/api/src/modules/issue-claims/issue-claim.service.test.ts`
- `apps/api/src/modules/issues/__tests__/issues.test.ts`
- `apps/api/src/modules/issues/__tests__/issues.auto-assignee.test.ts`
- `apps/api/src/modules/execution-requests/execution-request.service.test.ts`

## Verification

| Check | Result |
| --- | --- |
| `pnpm --filter @876/projects-api exec vitest run src/modules/issue-claims/issue-claim.service.test.ts --maxWorkers=2` (before implementation) | Failed (observed): `5 failed \| 25 passed` |
| same command (after implementation) | Passed (observed): `30 passed` |
| `pnpm --filter @876/projects-api exec vitest run src/modules/issues/__tests__/issues.test.ts src/modules/execution-requests/execution-request.service.test.ts --maxWorkers=2 -t "In progress sets the holder\|claim enforcement switch"` (before implementation) | Failed (observed): `6 failed \| 3 passed \| 155 skipped` |
| same command (after implementation, before the Team-transfer case was added) | Passed (observed): `9 passed \| 155 skipped` |
| `pnpm --filter @876/projects-api exec vitest run src/modules/issues/__tests__/issues.test.ts --maxWorkers=2 -t "In progress sets the holder"` (after adding the Team-transfer case) | Passed (observed): `7 passed \| 132 skipped` |
| `pnpm --filter @876/projects-api exec vitest run src/modules/issue-claims src/modules/issues src/modules/execution-requests --maxWorkers=2` | Passed (observed): 37 test files passed, 7 skipped (44); 522 tests passed, 54 skipped (576) |
| `NODE_OPTIONS=--max-old-space-size=6144 pnpm --filter @876/projects-api typecheck` (first run) | Failed (observed): `src/modules/issues/issues.service.ts(1624,36): error TS2551: Property 'goalId' does not exist on type 'SerializedIssue'. Did you mean 'goal'?` |
| same command (after fixing the goal comparison) | Passed (observed): exit 0, no diagnostics |
| `pnpm exec prettier --write <the nine changed source/test files>` | Exit 0 (observed). Prettier also reformatted unrelated pre-existing lines; those were restored so the diff stays in scope, while changed lines keep Prettier formatting. |
| `pnpm exec eslint --config eslint.config.mjs --fix <the nine changed source/test files>` (from `apps/api`) | Exit 1 (observed): pre-existing `@typescript-eslint/no-explicit-any` errors in the `issue-claim.service.test.ts` in-memory store helper and pre-existing unused-variable warnings at `execution-request.service.ts:1305`; no findings on changed lines. |
| `eight76 check --changed` | Not run: the Brief and its worker rules name the targeted Vitest suite and API typecheck explicitly. |
| Full API test suite, build, boundary checks, deploy, live PostgreSQL verification | Not run: the worker rules prohibit them for this task. |

The test run logs Prisma `P1001` warnings because the unit-test environment points at `127.0.0.1:1`; those paths are guarded and every assertion passed.

## Deviations

- `update()` also runs the hold-release path for Team transfers that remap an Issue out of a `started` state, with a test in `issues.test.ts`, because requirement 4 applies whenever the Issue moves category.
- `execution-request.service.test.ts` now expects a blocked `ISSUE_CLAIMED` result when `ISSUE_CLAIMS_ENFORCEMENT=off` instead of `reserved`; `issues.auto-assignee.test.ts` gained transaction mocks needed by the new `update()` path.
- `issue-claim.defect.ts` and `issue-claim.pathcheck.ts` were left untouched as excluded by the Brief.

## Known limitations

- `IssueClaim.projectId` and `ClaimRequest.projectId` are non-nullable, so an Issue with no Project cannot receive a hold from `update()`; the update itself still runs.
- When neither the Team nor the organization has an active started workflow state, `update()` cannot recognize the `in-progress` or `claim-in-progress` key that `moveForClaim` would create on demand, because no workflow state exists yet for the update to target.
- Not run: `eight76 check --changed`, because the Brief and its worker rules name the targeted Vitest suite and API typecheck explicitly.
- Not run: the full API test suite, build, boundary checks, deploy or live PostgreSQL verification; the worker rules prohibit them for this task. The plan's real-PostgreSQL race check remains for the owner.

## Follow-up actions

- Run the plan's live PostgreSQL concurrency check: two sessions set one Issue In progress at the same moment and one wins.
- Decide whether projectless Issues should be able to hold a session or whether the existing non-null `IssueClaim.projectId` constraint is intended.
- Decide whether `update()` should create a started workflow state through `moveForClaim` when a workflow has none, or continue requiring the state to exist first.
