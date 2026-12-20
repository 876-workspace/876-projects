# Leftover process cleanup for Rex workers

## Summary
When the forwarder records a terminal (exit, cancel, max-runtime, lost) for a recipe block, it now finds processes the worker left running, waits the leftover grace period, stops them with `stopVerified`, logs them in the process-path format and adds them to terminal metadata as `leftoverProcesses`. Blocks adopted from a user terminal are never swept.

## Changed files
- `cli/src/daemon/cleanup.ts`: new `sweepLeftovers` (uses `liveProcessGroup`, `stopVerified`).
- `cli/src/runtimes/rex-forwarder.ts`: `sweepLeftovers` option; sweep before the terminal op; `leftoverProcesses` metadata; log line.
- `cli/src/daemon/index.ts`: wires the option with the engine's leftover grace.
- Tests: `cli/src/daemon/cleanup.test.ts`, `cli/src/runtimes/rex-forwarder.test.ts`.

## Checks
- `pnpm --filter ./cli exec vitest run src/runtimes/rex-forwarder.test.ts src/daemon/cleanup.test.ts`: 54 passed, observed.
- `pnpm --filter ./cli typecheck`: clean, observed.
- `pnpm check:architecture`: passed, observed.

## Deviations
- Rex reports only the child pid, no process group, so leftovers are found through that pid's group, session and descendants (`pgid`/`sid` equal to the pid).
- The sweep runs before the terminal op is queued so the list can be in its metadata. When leftovers exist, the forwarder queue waits one grace period (default 120s). With none, there is no wait.
