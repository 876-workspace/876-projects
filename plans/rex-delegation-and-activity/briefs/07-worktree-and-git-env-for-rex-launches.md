# Worktree and git environment for Rex launches

Issue: PROJ-1065. Base: `feat/rex-launch-owner` (Brief 06). Branch: `feat/rex-worktree`.

## Current code
Isolated worktree plus dependency install: `worktree.ts:265`, `delegations.ts:894-906`. Overlapping-checkout warning: `delegations.ts:920-929`. Non-interactive git/ssh env: `git-env.ts:13,28`. The Rex path skips all three; it only passes `--cwd` (`rex-runner.ts`).

## Target
- Move worktree preparation and the overlap warning into `cli/src/daemon/launch/workspace.ts`; both paths call it before launch, and the Rex launch uses the prepared path as `--cwd`. Worktrees stay opt-in (Decision D13).
- Merge `git-env.ts` output into the Rex worker env (through `launch/worker-env.ts`).
- Owned-worktree bookkeeping (`owned-worktrees.json`) records Rex launches so cleanup removes them after exit.
- Tests: Rex launch with `--worktree` gets a worktree cwd and git env; without it, cwd unchanged; overlap warning emitted for both paths.

## Rules
- Pre-launch: move code, do not wrap it; no compatibility re-exports, no version fields.
- Do not commit. Write the report to `plans/rex-delegation-and-activity/reports/<this file name>`: summary, changed files, checks run with results, deviations.
- Checks: scoped vitest for the files you touch (`pnpm --filter ./cli exec vitest run <paths>`), `pnpm --filter ./cli typecheck`, `pnpm check:architecture`.
- Audit with file and line references: `plans/rex-delegation-and-activity/reports/delegation-parity-audit.md`.
