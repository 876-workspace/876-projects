# Fix the typecheck errors left by the memory hold removal

Issue: PROJ-336 · Plan: Remove the memory holds from launches and checks, Phase 1 (corrective) · Worker: Codex Terra high

## Objective

`tsc --noEmit` in `cli/` reports seven errors that the memory hold removal left behind. Remove the dead code they point at. Don't replay Briefs 01, 01a or 01b.

## Where you work

`cli/src/daemon/index.ts` and `cli/src/daemon/local-tools-refresh.ts`, plus any other file `tsc` then names. Worktree `/root/wt/remove-memory-holds`.

## Facts you need

- `HeavyCheckParams` in `sdk/src/agent-daemon/protocol.ts` is now `{ jobClass?: HeavyClass }`; `key` and `costMb` were deleted on purpose because they only fed memory admission.
- `index.ts` lines ~904–911, in the `heavy.check` handler, still validate `params.key` and `params.costMb`. Delete those two checks. Keep the `jobClass` check.
- `local-tools-refresh.ts` line ~335 passes `maxWaitMs` to `queue.enqueue`. `HeavyRequest` no longer has it, because a heavy job no longer has a wait limit that fails it. Delete the property. If `LOCK_WAIT_MS` has no other use, delete it. If something else reads it, say so in the report and keep it.
- Don't re-add any field to the protocol types.

## Requirements

1. `tsc --noEmit` in `cli/` exits 0.
2. Behaviour of the remaining checks is unchanged.

## Constraints

- Run the typecheck with `NODE_OPTIONS=--max-old-space-size=3072 node node_modules/typescript/bin/tsc --noEmit -p .` from `cli/`, and judge it by exit code, not by output. Don't call `eight76 heavy`.
- Also run `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false pnpm exec vitest run src/daemon/local-tools-refresh.test.ts src/heavy.test.ts` from `cli/`.
- `node_modules` in the worktree is a set of links to the main checkout's packages, with `@876/projects` pointing at this worktree's `sdk`. Don't run `pnpm install`, `pnpm add` or anything that rewrites `node_modules`.
- Don't commit, push, switch branches, stash or reset.

## Verification

The typecheck exit code and the two test files.

## Deliverables

The change and a report with each command, its exit code and observed or not run.
