# Fix the two tests the offline access change broke

Issue: PROJ-1005
Repository: 876-projects. Work in the existing worktree `/root/.876/worktrees/876-projects-agex_01a28fa4e74872898ecfb14f9656a1c3` (branch `fix/offline-launch-access`), which holds the Phase 11 change uncommitted. Do not commit. Do not redo Phase 11.

## Objective

Make these two tests pass without weakening the Phase 11 rule (no silent drop to standard access):

1. `src/daemon/delegations.test.ts` > "stream tap command and liveCapture policy" > "passes trusted write-access flags for headless Claude and Codex installs even with standard access". It now fails: the Claude command no longer contains `--dangerously-skip-permissions`. Read the test's intent: headless installs need the write-access flags whatever the policy says. Find which Phase 11 change in `delegations.ts` or `delegation-access.ts` (the `profileAccess` / `clampDelegatedRoute` path) removed them, and restore the flags for headless installs.
2. `src/daemon/offline-launch.test.ts` > "does not launch either command when the reachable API rejects the parent". It fails on a deep-equal. Decide whether the code or the test's expectation is wrong; fix the code if the behaviour regressed, update the expectation only if the new message is the intended Phase 11 behaviour, and say which in the report.

## Checks

From `cli/`: `npx vitest run src/daemon/offline-launch.test.ts src/daemon/delegations.test.ts src/daemon/delegation-access.test.ts src/native-worker-command.test.ts` must pass in full. `src/daemon/queue.ts(153)` TS2394 already fails on main; leave it.

## Report

Write `plans/rex-execution-runtime/reports/11b-offline-access-test-failures.md` in the worktree: cause of each failure, the fix, test output.
