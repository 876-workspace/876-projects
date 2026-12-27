# Lock order of a held Issue

Result: completed, with one limitation below. Issue: PROJ-1508. Not committed.

## Summary

A status change by a session now takes the Issue's claim lock before the Issue row, the order a worker launch uses. Before the fix, all 15 launch races failed with PostgreSQL `40P01 deadlock detected`. After it, every race ends with one winner, one `ISSUE_CLAIMED` and one open hold.

## How it works now

`update()` and `claimIssue` both take the lock `issue-claim:<tenant>:<issue>` before they write the Issue row. Whichever arrives second waits there, then sees the first session's hold and is refused with `ISSUE_CLAIMED`. `claimIssue` takes the lock again inside `update()`'s transaction, which PostgreSQL allows. An update without a session or a status takes no lock.

## Changes

- `apps/api/src/modules/issue-claims/issue-claim.service.ts`: the key text is in one helper, `issueClaimKey`, shared by `lockClaimKeys` and the new exported `lockIssueClaim`. `index.ts` already re-exports the service, so it is unchanged.
- `apps/api/src/modules/issues/issues.service.ts` (`update`): when the request has a session and a status, reads the Issue id without a lock and takes `lockIssueClaim` before `retrieveIssueForUpdate`. An unknown Issue takes no lock and still returns `projects/issue-not-found`.
- `apps/api/src/modules/issue-claims/issue-claim.race.integration.test.ts`: two races, 15 rounds each with a fresh Issue.
- `apps/api/vitest.delivery-db.config.ts`: lists the new test.

Prettier also reformatted some existing lines in `issue-claim.service.ts`.

## Verification

Run from `apps/api`. The database commands used `PROJECTS_TEST_DATABASE_URL=postgresql://delivery:delivery@127.0.0.1:55438/delivery_test` and `PROJECTS_DELIVERY_DB_TESTS=1`.

| Check | Result |
| --- | --- |
| `pnpm exec vitest run -c vitest.delivery-db.config.ts src/modules/issue-claims/issue-claim.race.integration.test.ts`, before the fix | Failed (observed): 1 failed, 1 passed. Test 2 (status change against launch) failed with `40P01` in 15 of 15 rounds. Test 1 passed. |
| same command, after the fix and formatting | Passed (observed): 2 passed |
| `pnpm exec vitest run src/modules/issue-claims src/modules/issues --maxWorkers=2`, after formatting | Passed (observed): 35 files passed, 7 skipped; 491 tests passed, 40 skipped |
| `pnpm exec prettier --write` on the four changed code files | Exit 0 (observed) |
| `pnpm exec eslint` on the four changed code files | No findings (observed); it printed a `no-html-link-for-pages` configuration notice |
| Typecheck | Not run: the Brief leaves it to the orchestrator |

`pnpm run generate` was run first, because the worktree had no Prisma client. Its output is gitignored.

## Known limitations

- Read from the code, not reproduced: `bulkUpdate` locks every Issue row and then calls `update()` with that transaction, so a bulk status change by a session still takes the row before the claim lock. It can still deadlock against a launch. A fix would take all claim locks in `bulkUpdate` before its row locks. It is outside this Brief's scope (`update`).

## Follow-up actions

- Run the API typecheck.
- Decide whether to fix the lock order in `bulkUpdate`.
