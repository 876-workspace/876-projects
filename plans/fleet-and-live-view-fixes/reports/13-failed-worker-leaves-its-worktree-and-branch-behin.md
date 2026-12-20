# Failed worker leaves its worktree and branch behind: report

Issue: PROJ-1104. Branch: `fix/proj-1104-failed-worker-leaves-its-workt`. Pull request: https://github.com/876-workspace/876-projects/pull/516 (into `main`).

## Summary

Daemon worktrees now record the commit they started at. Cleanup removes a clean daemon worktree whose head is still that commit and deletes its branch when the branch has no commits beyond it. A launch onto an existing branch frees it first when the branch has no commits beyond its start and only clean daemon worktrees hold it, so the relaunch succeeds.

## Changed files

- `cli/src/daemon/cleanup.ts` (`OwnedWorktree`, `worktreeFacts` `start` option, empty branch deletion in `runCleanup`)
- `cli/src/daemon/worktree.ts` (`start` on owned entries, `releaseEmptyBranch`)
- `cli/src/daemon/cleanup.test.ts`
- `cli/src/daemon/worktree.test.ts`

## Checks

| Command | Result |
| --- | --- |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/cleanup.test.ts src/daemon/worktree.test.ts` | 40 passed |
| `pnpm --filter @876/agent-runtime typecheck` | passed |
| `pnpm check:architecture` | passed |

## Deviations

None.

## Left undone

- Worktrees recorded before this change have no `start` and are judged only against the tracked bases.
- Remote copies of deleted empty branches are not removed.
