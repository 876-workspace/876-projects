# Lock order of a held Issue

Issue: PROJ-1508. Branch: `fix/issue-holder`. Report: `reports/01a-lock-order-of-a-held-issue.md`

## Objective

Setting an Issue In progress and launching a worker on it at the same moment never deadlocks. Exactly one of two sessions gets the Issue.

## Scope

- `apps/api/src/modules/issues/issues.service.ts` (`update`)
- `apps/api/src/modules/issue-claims/issue-claim.service.ts` and its `index.ts`
- one new test, `apps/api/src/modules/issue-claims/issue-claim.race.integration.test.ts`, listed in `apps/api/vitest.delivery-db.config.ts`

## Current code

- Brief 01 is committed on this branch (`ef437f9e2`) and reviewed. Keep its behaviour.
- `claimIssue` takes the advisory lock `issue-claim:<tenant>:<issue>` first (`lockClaimKeys`), then `moveForClaim` updates the Issue row. Worker launches use this order.
- `update()` takes the Issue row first (`retrieveIssueForUpdate`), then calls `claimIssue`, which waits for the advisory lock. The two orders can deadlock, and PostgreSQL then fails one request with an error that is not `ISSUE_CLAIMED`.

## Requirements

1. In `update()`, when the request has a session and a status, take the same advisory lock before the Issue row. Find the Issue id with a read that does not lock.
2. Use one exported helper for the key, shared with `lockClaimKeys`. Do not write the key text twice.
3. Taking the lock again inside `claimIssue` stays, because PostgreSQL allows it in the same transaction.
4. An update without a session or without a status takes no advisory lock.
5. An unknown Issue still returns `projects/issue-not-found`.

## Tests to write

On a real PostgreSQL, following `delivery.worker-auth.integration.test.ts` for the fixtures. Use two Runs with one live session each, and repeat every race 15 times with a fresh Issue:

1. Two sessions call `update` with the started status together: one succeeds, the other gets `ISSUE_CLAIMED`, and one open claim exists.
2. One session calls `update` while the other calls `claimIssue` in its own transaction: one wins, the other is refused with `ISSUE_CLAIMED`, and no other error appears.

Run them against the code before the fix too, and report whether test 2 failed there.

## Verification

- Database: `PROJECTS_TEST_DATABASE_URL=postgresql://delivery:delivery@127.0.0.1:55438/delivery_test` with `PROJECTS_DELIVERY_DB_TESTS=1`. It is a throwaway server for these tests, already migrated.
- `pnpm exec vitest run -c vitest.delivery-db.config.ts src/modules/issue-claims/issue-claim.race.integration.test.ts` in `apps/api`
- `pnpm exec vitest run src/modules/issue-claims src/modules/issues --maxWorkers=2` in `apps/api`
- Do not run a typecheck: the machine is shared, and the orchestrator runs it. Do not commit.
