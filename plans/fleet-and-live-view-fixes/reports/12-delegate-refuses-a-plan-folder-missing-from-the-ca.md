# delegate refuses a plan folder missing from the caller's checkout: report

Issue: PROJ-1095. Branch: `fix/proj-1095-delegate-refuses-a-plan-folder`. Pull request: https://github.com/876-workspace/876-projects/pull/515 (into `main`).

## Summary

The plan folder check in `prepareIsolatedWorktree` looked only at the caller's HEAD. It now falls back to the launch base, and its error names the branch it looked at and suggests `--base`.

## Changed files

- `cli/src/daemon/worktree.ts` (`resolvePlanSource`, `planFolderEntries`, `verifyPlanEntries`)
- `cli/src/daemon/worktree.test.ts`

## Checks

| Command | Result |
| --- | --- |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/worktree.test.ts` | 12 passed |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/delegations.test.ts src/daemon/launch-recipe.test.ts src/daemon/launch-recipe-builder.test.ts` | passed |
| `pnpm --filter @876/agent-runtime typecheck` | passed |
| `pnpm check:architecture` | passed |

## Deviations

None.

## Left undone

- Falling back to the imported plan in 876 Projects when no local ref has the folder.
