# Update the integration tests that assert the memory hold

Issue: PROJ-336 · Plan: Remove the memory holds from launches and checks, Phase 1 (corrective) · Worker: Codex Terra high

## Objective

Briefs 01 and 01a removed the memory holds. Two daemon integration tests still assert the removed behaviour: a launch with little free memory is queued. Update them to the new behaviour. Change tests only. Don't touch production code, and don't replay Briefs 01 or 01a.

## Where you work

`cli/src/daemon/daemon.integration.test.ts` only. Worktree `/root/wt/remove-memory-holds`.

## Facts you need

- Failing now, with `expected 'running' to be 'queued'`:
  - "keeps a launch queued while memory is short, then starts it" (around line 295). It sets `meminfo = 'MemAvailable: 102400 kB'` and expects `queued.state` to be `queued`.
  - "keeps a queued launch across a daemon restart and starts it" (around line 410). It queues a launch the same way and expects `queued` before it stops the daemon.
- A launch is no longer held for memory. With 100 MB available it is admitted and its state is `running`. The daemon prints one warning line, "low memory: <n> MB free; the kernel may end a worker", when free memory is under 5% of total.
- Queue persistence across a restart must stay covered. Use a hold that still exists: a launch queued behind a dependency (`after: ['<id>']`) or behind the worker limit if that still queues. The test at line ~309, "queues a launch until its dependency has finished", shows the dependency pattern.
- Sixteen other tests fail on `origin/main` for unrelated reasons (`eligibility.test.ts`, `delegations.test.ts`, `fleet-board.test.ts`, `engine.test.ts`, the `fleet-acceptance.*` and `incident-replay` suites, and three worker-limit tests in this file). Leave them.

## Requirements

1. Rewrite the first test so a launch with 100 MB available starts as `running` and the daemon logs the low-memory warning. Rename it to say that.
2. Rewrite the second test so it keeps its purpose, a queued launch survives a daemon restart and then starts, using a dependency hold instead of memory. Rename it if its name mentions memory.
3. No test may reference `MemAvailable` as a reason for queueing.

## Constraints

- Scoped run only, from `cli/`: `npx vitest run src/daemon/daemon.integration.test.ts --maxWorkers=1`. No typecheck, no full suite, no `eight76 heavy`.
- `node_modules` in the worktree is a set of links to the main checkout's packages, with `@876/projects` pointing at this worktree's `sdk`. Don't run `pnpm install`, `pnpm add` or anything that rewrites `node_modules`. Run vitest with `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false`.
- Don't commit, push, switch branches, stash or reset.

## Verification

Run the file. Only the three worker-limit tests named above may fail.

## Deliverables

The change and a report with the command, result and observed or not run.
