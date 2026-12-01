# Report 12: branch test failures

## Causes and changes
1. **issues.test.ts (7 tests).** The Issue read now calls `liveClaimsForIssues` (0dff5e4b), which uses the real Prisma client; the test mocked every other repository but not this one. The code is right. Fix: mock `issue-claims/issue-claim.reads.js` returning an empty map, at `apps/api/src/modules/issues/__tests__/issues.test.ts:226`. No assertion changed.
2. **incident-replay (3 cases: 5, 10 and one more).** Real, not memory. `startDelegation` in `cli/src/daemon/delegations.ts:545` now reads the recorded `--after` from `delegations.list(parent, {taskId})` and fails with "delegation was not found" when the snapshot is missing. The test fake returned `data: []`. The code is right. Fix: the fake's `list` returns a snapshot for the requested `taskId` (`cli/src/daemon/__tests__/incident-replay.integration.test.ts:~383`). No assertion changed.

## Checks
- `cd apps/api && npx vitest run src/modules/issues/__tests__/issues.test.ts --maxWorkers=1`: 103 passed.
- `cd apps/api && npx vitest run src/modules/issue-claims --maxWorkers=1`: 4 files, 42 passed.
- `cd cli && npx vitest run src/daemon/__tests__/incident-replay.integration.test.ts --maxWorkers=1`: before 3 failed, 11 passed; after 14 passed.
- `cd cli && npx tsc --noEmit`: ran out of memory on this host; not verified.
