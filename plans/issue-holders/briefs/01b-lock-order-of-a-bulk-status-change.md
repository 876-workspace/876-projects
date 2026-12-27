# Lock order of a bulk status change

Issue: PROJ-1508. Branch: `fix/issue-holder`. Report: `reports/01b-lock-order-of-a-bulk-status-change.md`

## Objective

A session that sets several Issues In progress at once never deadlocks against a worker launch on one of them.

## Scope

- `apps/api/src/modules/issues/issues.service.ts` (`bulkUpdate`, and `update` only when a shared helper helps)
- `apps/api/src/modules/issue-claims/issue-claim.race.integration.test.ts`

## Current code

- Briefs 01 and 01a are committed on this branch and reviewed. Keep their behaviour.
- `bulkUpdate` (line 3053) locks every Issue row in sorted order with `retrieveIssueForUpdate`, then calls `update()` with the same transaction. `update()` takes the claim lock after that, so the order is again row first, claim second.
- `lockIssueClaim(tx, tenantId, issueId)` in `issue-claim.service.ts` takes the claim lock.

## Requirements

1. When the call has a session and at least one Issue gets a `set-status` operation, take the claim locks of those Issues before the first row lock. `body.operationsByIssue?.[id] ?? body.operations` decides the operations of an Issue.
2. Take them in the sorted order of the Issue ids, so two bulk calls cannot deadlock against each other.
3. An unknown Issue still returns `projects/issue-not-found`, and access checks stay as they are.
4. A bulk call without a session or without a status takes no claim lock.

## Tests to write

In the race test, 15 rounds each, with fresh Issues:

1. One session sets two Issues In progress with `bulkUpdate` while the other launches on the second one with `claimIssue`. No error other than the refusal `ISSUE_CLAIMED` appears, and each Issue has at most one open claim.

Run it against the code before the fix too, and report the result.

## Verification

- `pnpm exec vitest run -c vitest.delivery-db.config.ts src/modules/issue-claims/issue-claim.race.integration.test.ts` in `apps/api`, with `PROJECTS_DELIVERY_DB_TESTS=1` and `PROJECTS_TEST_DATABASE_URL=postgresql://delivery:delivery@127.0.0.1:55438/delivery_test`
- `pnpm exec vitest run src/modules/issue-claims src/modules/issues --maxWorkers=2` in `apps/api`
- Do not run a typecheck: the orchestrator runs it. Do not commit.
