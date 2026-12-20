# Worktree and git environment for Rex launches

## Summary
Worktree preparation and the overlapping-checkout warning moved from `delegations.ts` into `cli/src/daemon/launch/workspace.ts` (`prepareWorkspace`). `startDelegation` calls it once, before the T3/Rex/process split, so both launch paths share it and the Rex launch passes the prepared path as `--cwd`. Worktrees stay opt-in (D13).

Findings that differ from the Brief's description:
- After commit 956b177f2 the Rex path already took its env from `buildWorkerEnv`, which merges `nonInteractiveGitEnv` (`launch/worker-env.ts`). No change was needed; a test now asserts `GIT_TERMINAL_PROMPT=0` on a Rex launch.
- `prepareIsolatedWorktree` already records the worktree in `owned-worktrees.json`, and cleanup reads that file by path regardless of runtime, so no bookkeeping change was needed. The unit test checks the record is written.
- `plans/rex-delegation-and-activity/reports/delegation-parity-audit.md` does not exist in this worktree; not consulted.
- The 876 MCP tools were not available; no `projects_context`, `execution.report` or `projects_session` calls were made.

## Changed files
- `cli/src/daemon/launch/workspace.ts` (new)
- `cli/src/daemon/launch/workspace.test.ts` (new)
- `cli/src/daemon/delegations.ts` (inline worktree/overlap block replaced by `prepareWorkspace`; unused imports removed)
- `cli/src/daemon/delegations.test.ts` (Rex with `--worktree`, Rex without)

## Checks
- `pnpm --filter ./cli exec vitest run src/daemon/launch/workspace.test.ts src/daemon/delegations.test.ts src/daemon/worktree.test.ts`: 3 files, 67 tests passed (observed, before prettier on the two new files).
- `pnpm --filter ./cli typecheck`: passed (observed).
- `pnpm check:architecture`: passed (observed).

## Deviations
- The overlap warning for the Rex path is covered by the shared `prepareWorkspace` unit test, not a separate Rex launch test.
- A Rex launch test of cleanup removing the worktree after exit was not added.
