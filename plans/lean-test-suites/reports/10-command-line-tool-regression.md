# Command line tool regression

Status: final. Brief `impbrf_01a2ab7411f374dcb5da48359ae2419e`. Changes are uncommitted in `/root/wt/fix-tests-projects`.

## Summary

The `cli` suite passes: 206 files, 2510 tests passed, 1 skipped. It has to run outside an agent session (see Verification).

- **Descendant-tracking failures:** caused by the shared process-table read in b4e26592d. A scan that began before a child started was reused, so the child was missing from the table.
- **Product change:** b4e26592d's changes to `engine.ts` and `observer.ts` are removed. Both files now match `origin/main`.
- **Queued launch across a restart:** the test daemon found the real Rex workers on this machine and counted them against its limit of 1. It fails the same way on main.

## Changed files

| File | Change |
| --- | --- |
| `cli/src/daemon/engine.ts` | b4e26592d removed: shared process read, early leader signal, launch waiting for an admission pass |
| `cli/src/daemon/observer.ts` | b4e26592d removed: parallel `/proc` reads |
| `cli/src/daemon/engine.test.ts` | Kept from the earlier worker: the scoped launch uses a unique Execution id. A fixed `exe_1` names a systemd unit that collides between runs. Assertions unchanged |
| `cli/src/daemon/daemon.integration.test.ts` | Rex client mocked to a missing binary. Assertions unchanged |
| `cli/src/daemon/offline-launch.test.ts` | Two expectations updated, below |

The earlier worker's `engine.ts` edit (removing only the shared read) is superseded by the full removal.

### Expectation changes in `offline-launch.test.ts`

| Case | Old | New | Why |
| --- | --- | --- | --- |
| Unreachable delegate | `Error [network/offline]: No internet connection. …` | `No internet connection. …` | Since 3f035e59e (#586) an unreadable catalog no longer stops the model check, so a later call reports the outage, without the prefix |
| 402 launch | `errors[0]` is the 402 notice | `errors[0]` is the uncatalogued-model warning, `errors[1]` the 402 notice | 3f035e59e added that warning, and the model is checked first |

The unreachable-delegate case now also sets `PROJECTS_EXECUTION_ID`. Without it, the command stops at "Start a Projects session before requesting a recipe", with an extra `reason` field (2b0f6f366, intended). That would no longer test the outage, and `delegate-cli.test.ts` already covers the missing session.

## How it works now

Process handling is main's: every read of the process table is fresh, and cancel signals after that read.

What b4e26592d aimed for is gone: a cancel or launch on a busy machine can be slow to answer, and its comment says a cancel can exceed the client's 2 s timeout. No test in the suite needs it. If it is wanted, it should be redone so a stop never reuses a read that began before the request.

## Verification

### `engine.test.ts` alone, failures of 71 in 5 runs

| Side | Raw | Without the artifact | Descendant cases |
| --- | --- | --- | --- |
| `origin/main` | 3, 1, 2, 3, 3 | 2, 0, 1, 2, 2 | 0 in every run |
| Committed branch (8cfa3bc06) | 6, 7, 6, 7, 4 | 5, 6, 5, 6, 3 | 4, 4, 4, 4, 1 |
| Earlier worker's edits | 1, 1, 1, 1, 1 | 0, 0, 0, 0, 0 | 0 in every run |

The artifact is one adoption case that timed out on every side because my temporary comparison copies sat untracked in the worktree, and adoption hashes untracked files. It passed once they were removed.

### Named files, 5 runs each

| File | This tree | `origin/main` (149cd5a3a, own tests) |
| --- | --- | --- |
| `engine.test.ts` | 71/71 ×5 | above |
| `offline-launch.test.ts` | 19/19 ×5 | 5 failed ×5 (not investigated) |
| `fleet-acceptance.heavy` | 6/6 ×5 | 7/7 ×5 |
| `session-updates.test.ts` | 10/10 ×5 | 3 failed once, then 10/10 ×4 |
| `commands.test.ts` | 50/50 ×5 | 1 failed once, then 50/50 ×4 |
| `daemon.integration.test.ts` | 19/19 ×5 | queued-restart case failed ×5 |
| `delegations.test.ts` | 60/60 ×5 | 60/60 ×5 |

H2, session updates, the steady-output writer and the delegation case needed no test edit. I did not run them on the committed branch, so I cannot say whether the removal or machine load explains the earlier failures.

### Checks

| Check | Result |
| --- | --- |
| `pnpm typecheck` in `cli` | passed |
| ESLint on the five changed files | 0 errors, 2 warnings |
| `pnpm lint` in `cli` | **failed**: 9 errors, none in the five changed files |
| `pnpm test`, detached, agent variables unset | 2510 passed, 1 skipped |
| `pnpm test`, inside this agent session | 6 failed |

Of those 6, five pass when detached: hooks walk the process tree and find the agent running the tests, and `REX_BLOCK` leaks in. The sixth, the out-of-memory case (PROJ-216), passed 5 of 5 alone and also failed on main under load, so it is load-sensitive.

## Left

- The 9 lint errors (`index.ts`, `path-index.ts` and four test files).
- The hook tests are not isolated from the process tree or `REX_BLOCK`.
- The out-of-memory case can fail on a loaded machine.
