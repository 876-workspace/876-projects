# Restore the worker limit as a warning

Issue: PROJ-336 · Plan: Remove the memory holds from launches and checks, Phase 1 (corrective) · Worker: Codex `gpt-6.2-sol` medium

## Objective

Brief 01 removed the memory holds correctly, but it also turned the worker limit into a hold. Before the change the worker limit only warned: an admitted launch past the limit printed a capacity warning and started anyway (the Goal says slot limits never refuse or hold a launch). My Brief 01 wording ("a worker slot is free") caused it. Put the old behaviour back and keep everything else. Don't replay Brief 01 and don't touch its report.

## Where you work

The files Brief 01 already changed: `cli/src/daemon/queue.ts`, `delegate-admission.ts`, `engine.ts` and their tests.

## Facts you need

- `queue.ts` now exports `workerSlotReason(workers, maxWorkers)`. It is used in `delegate-admission.ts` (lines ~141 and ~189) and `engine.ts` (lines ~2119 and ~2572) to queue a launch when `workers >= maxWorkers`.
- Before Brief 01, `capacityWarnings` in `queue.ts` returned a `MACHINE_AT_CAPACITY` warning: "<n> workers running, <machine> allows <max>; launching anyway."
- Three tests in `cli/src/daemon/engine.test.ts` fail because of the change: "admits a launch past the worker limit with a capacity warning", "re-reads the worker cap on each admission pass" and "starts another worker without waiting for a slot". They describe the behaviour to restore. These fail on `origin/main` for other reasons only: "sends the terminal updates before acknowledging a queued cancellation", and four in `eligibility.test.ts`, one in `delegations.test.ts`, one in `fleet-board.test.ts`. Leave those.
- `defaultWorkerCap` was deleted; the default cap is now half the cores. Keep that, and keep `machine.json` `maxWorkers` working.

## Requirements

1. Delete `workerSlotReason` and every use that queues a launch on the worker limit. A launch past the limit is admitted with the `MACHINE_AT_CAPACITY` warning, as before.
2. Restore `capacityWarnings` with its `workers` and `maxWorkers` inputs, and the warning text.
3. The board still shows slots used and the limit, and the dry run still prints the warning.
4. The three failing tests pass without being edited to a different expectation. Update any test Brief 01 changed only to fit the hold.
5. Heavy jobs still use `heavyConcurrencyLimit(cores)` as a limit on parallel heavy jobs (that one stays a queue, as Brief 01 set it).

## Constraints

- Scoped tests only, from `cli/`: `npx vitest run src/daemon --maxWorkers=1 --exclude '**/*.integration.test.ts'`. No full typecheck or full suite; don't call `eight76 heavy`.
- Don't commit, push, switch branches, stash or reset.

## Verification

Run the daemon tests and list every failing test. Only the pre-existing ones named above may fail.

## Deliverables

The change and a report with the command, result and observed or not run.
