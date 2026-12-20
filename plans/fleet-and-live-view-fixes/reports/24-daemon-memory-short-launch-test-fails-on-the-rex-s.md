# Daemon memory-short launch test fails on the Rex stack: report

Issue: PROJ-1094. Branch: `fix/proj-1094-daemon-memory-short-launch-tes` from `feat/rex-max-runtime`. Pull request: https://github.com/876-workspace/876-projects/pull/527 (into `feat/rex-max-runtime`).

## Summary

No PR in the stack introduced the failure. I ran the test at each stack commit (`20ade631`, `3b9ee67c`, `2b0f6f36`, `acb03b8d`, `a5f01272`, `d042bea7`, `74c838a8`) and at the commit before the stack (`20ade631~1`), and it fails at all of them; it fails on `main` too. The test arrived with a mirror merge on 2026-12-14 (`85298f0f`), and the engine never logged the warning it expects; it queued the launch on memory headroom instead.

The fix makes live free memory advice for daemon launches, as it already is for recipes (#482). The launch starts and the engine logs `low memory: N MB free; the kernel may end a worker`. The worker limit and memory pressure still hold launches.

## Changed files

- `cli/src/daemon/queue.ts` (`workerAdmissionHold` without the memory headroom hold; new `lowMemoryWarning`)
- `cli/src/daemon/engine.ts` (log the warning before spawning; `localReasonCode`)
- `cli/src/daemon/engine-admission.test.ts`

## Checks

| Command | Result |
| --- | --- |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/daemon.integration.test.ts -t 'memory is short'` | failed before, passes after |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/engine src/daemon/queue src/daemon/daemon src/daemon/delegations.test.ts src/daemon/heavy` | 215 passed |
| `pnpm --filter @876/agent-runtime typecheck` | passed |
| `pnpm check:architecture` | passed |

## Deviations

- The Issue asked which stack PR caused the failure; the answer is none, since the test has failed since it was imported.
- This changes daemon admission rather than the test, following the Issue's expected behaviour.

## Left undone

- `feat/rex-max-runtime` is already in `main`, so `main` needs the same change. The test passing on the other stack branches depends on this PR being merged into each of them, or into `main`.
