# Process tracking and exit reasons

Status: partial. Sections 1 to 6 are implemented; two gaps are listed under What is left.

## Changes
1. **Exit watch.** `engine.ts` already awaits `exited` for its spawn caller, classifies with `classifyExit` and ends the execution. New `cli/src/daemon/exit-reasons.ts` maps stored reasons to the orchestrator's reasons (`completed`, `exited-without-report`, `quota`, `invalid-model`, `auth`, `cancelled`, `oom`, `lost`, `crash`). `invalid-model` is derived from the model-error flag or a refusal pattern in the detail; no new stored reason was added.
2. **Sweep.** The engine already polls every 2 s and scans the pid registry every 10 s. A dead unheld process ends as `lost`, a live one is untouched. Added `Engine.sweepNow()` and the daemon request `sweep` (`sdk/src/agent-daemon/protocol.ts`, `cli/src/daemon/index.ts`). No separate 30 s loop was added.
3. **Board refresh.** `fleet board` and `fleet status` (not `--local`) call `sweep` (2 s) first. If the daemon is down they print `Local daemon not running; board may be stale.` and continue.
4. **Wait.** `eight76 wait` returns the end event as before and now exits 0 `completed`, 3 `quota`, 4 `invalid-model` or `auth`, 1 for other end reasons and for an inactivity stall. Events that are not an end (a plain report event) still exit 0. JSON output adds `workerEndReason`.
5. **Model as given.** `resolveLaunchProfile` sets the profile's model to `target.model`. A model id with an effort suffix plus an effort is refused with code `invalid-model`, naming both.
6. **Handle.** Text summary no longer shows the pid; added `Check your workers at least every 5 minutes with eight76 wait or eight76 fleet board.` after the wait hint. `--json` already carried `executionId`, `pid`, `machine`, `confirmedAt` and `waitCommand`.

## Tests (vitest, --maxWorkers=1)
- `exit-reasons.test.ts`: one case per mapping row, exit codes, reset time. Passed.
- `engine.test.ts` new `sweepNow` test: live pid untouched, dead pid ends `lost`. Passed.
- `fleet-command.test.ts`: sweep before board read; daemon-down note. Passed.
- `profiles.test.ts`: `--profile` with `--model` keeps the model; suffix plus effort refused. Passed.
- `commands.test.ts`: wait exit codes updated (1, 3). Passed (39 of 39).
- `engine.test.ts` still has 4 failures: three queue/slot-limit tests and "reports a live managed worker whose observer registration was refused". I did not touch that code and did not run the suite on a clean tree to confirm they fail there too.
- Typechecks not run, as the Brief says.

## What is left
- `offline-launch.ts` awaits `exited` only with `--wait`; the CLI exits right after launch, so offline workers are ended by the later offline sync, not by an exit watch.
- The "no API call when nothing changed" sweep case has no dedicated test; the engine's existing scan was not changed.
