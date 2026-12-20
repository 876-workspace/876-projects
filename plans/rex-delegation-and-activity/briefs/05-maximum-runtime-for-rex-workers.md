# Maximum runtime for Rex workers

Issue: PROJ-1063. Base branch: `feat/rex-cancel` (Brief 04). Branch: `feat/rex-max-runtime`.

## Current code
- Process workers: `engine.ts` ~2909 sets `deadlineAt = spawnedAt + maxRuntimeMs`; the tick loop ~3669 stops the worker with intent `{ cause: 'max-runtime' }`.
- Rex workers: `startDelegation` (`cli/src/daemon/delegations.ts` ~1178–1285) uses `maxRuntimeMs` (`options.maxRuntimeMs ?? route.maxRuntimeMs`) only for the token TTL (~1030). No deadline is stored or enforced.
- `RexForwarder.recordLaunch(blockRef, executionId, pid)` records the start; the forwarder has a reconcile timer (`reconcileMs`) and persists `tracked` to `stateFile`.

## Target
1. Pass `maxRuntimeMs` to the forwarder at launch (extend `recordLaunch` or `register` with an optional `deadlineAt`), store `deadlineAt` on the tracked entry and persist it so it survives a daemon restart.
2. In the forwarder's reconcile pass, for each non-terminal tracked entry with `deadlineAt <= now()`: end it through the same path as Brief 04's `cancel`, with `terminationReason: 'max-runtime'`. Reuse one private helper for both.
3. Include `deadlineAt` (ISO) in the started runtime update metadata so the live view can show it.
4. Flip `maxRuntime: true` for Rex in `delegation-capabilities.ts`, set `maxRuntimeLimitMs` to match the process path, update its test.

## Behaviour
| Case | Result |
| --- | --- |
| No `maxRuntimeMs` | no deadline, unchanged |
| Deadline passes while running | block closed, Execution ends `max-runtime`, credentials revoked |
| Block exits before deadline | normal exit, no stop |
| Daemon restarts before deadline | deadline restored from state file and enforced |
| Restarted attempt (`restartAttempts`) | deadline counts from the first launch, not reset |

## Tests
Forwarder tests with a fake `now` for each row. Delegation test that `maxRuntimeMs` reaches the forwarder.

## Checks
Scoped vitest for `src/runtimes` and `src/daemon/delegations`, CLI typecheck, sdk `src/runtime`. Do not commit; report to `plans/rex-delegation-and-activity/reports/05-maximum-runtime-for-rex-workers.md`.
