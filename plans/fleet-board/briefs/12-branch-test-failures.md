# Brief 12: fix the test failures this branch introduced

Work only in `/root/wt/plan-fleet-board` (branch `feature/fleet-board`). These failures do not occur on `origin/main`; commits on this branch introduced them.

## Failures
1. `apps/api/src/modules/issues/__tests__/issues.test.ts`: 7 tests (`retrieve` by id and by identifier, sub-issue create, four reorder tests) fail in `liveClaimsForIssues` (`apps/api/src/modules/issue-claims/issue-claim.reads.ts`), which reaches an unmocked Prisma client ("Can't reach database server at 127.0.0.1:1"). Introduced by `0dff5e4b` (Issue claims).
2. `cli/src/daemon/__tests__/incident-replay.integration.test.ts`: three managed-delegation replay cases failed their launch-preflight assertions (see `plans/fleet-board/reports/01-projects-defects-report.md`, Verification). Re-run them first; they may pass, fail for a memory reason, or fail for a real reason.

## What to do
- Find the cause of each. If the code is right and the test setup is missing the new dependency, fix the setup: mock or inject the claims read the same way the module's other reads are mocked. Do not weaken assertions.
- If the code is wrong (for example, the Issue read must not fail when the claims read fails), fix the code and say so.
- Compare with `git show origin/main:<file>` where useful.

## Checks
Run each file alone with `--maxWorkers=1` (`--pool=threads` if forks exit). Both files must pass in full. Then re-run `src/modules/issue-claims` in `apps/api` to confirm nothing else broke.

## Constraints
No commits, pushes, deploys, migrations or MCP writes. Never delete, skip or loosen a test.

## Report
`plans/fleet-board/reports/12-branch-test-failures-report.md`: the cause of each failure, the change (file:line), every check with its command and result.
