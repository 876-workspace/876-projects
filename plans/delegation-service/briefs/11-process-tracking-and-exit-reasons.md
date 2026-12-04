# Process tracking and exit reasons

Issues: PROJ-281, PROJ-244 (wait misses stalled workers). Repository: this worktree, branch feat/delegation-service-defaults. Do not commit.
Read only the files named here and the ones you change. Don't read the rules library or other reports.

## Objective
The daemon knows, without the orchestrator asking, when any worker it is responsible for stops and why. The board never shows a dead worker as running, `eight76 wait` returns the moment a worker ends, and an explicit `--model` is launched exactly as given.

## Current code
| Concern | Where | What it does today |
|---|---|---|
| Spawn | `cli/src/daemon/processes.ts` `spawnManaged()` (line ~73) | Spawns detached, returns `{ pid, startTime, exited }`; `exited` resolves on the child's `exit`. Callers: `engine.ts` ~2950, `offline-launch.ts` ~236. |
| Classify | `cli/src/daemon/classify.ts` `classifyExit(facts)` (~137); used in `engine.ts` ~3440 and ~4191 | Turns exit code, signal, log tail and OOM facts into an `ExitClassification`. |
| Liveness | `cli/src/daemon/watcher.ts` `isProcessAlive(pid, startTime)`, `scanPidRegistry(homeDir)` | Same-process check (start time, not zombie); lists registered pids. |
| Board | `cli/src/daemon/fleet-command.ts` (~297 `api.executionBoard()`) | Reads the server board only. |
| Wait | `eight76 wait` in `cli/src/daemon/wait-health.ts` and its command | Waits on reports, heartbeats and an inactivity timeout (10 min default). |
| Profile | `cli/src/daemon/profiles.ts` `resolveLaunchProfile()` (~370), `withRequestedEffort()` (~349) | Applies a requested effort to the profile; a requested model does not replace the profile's model. |
| Confirmation | `cli/src/daemon/launch-confirmation.ts` | Phase 5: polls after launch until running, failed or unconfirmed. |

## Target behaviour
### 1. Exit watch (engine-spawned workers)
Start from `engine.ts` ~3440: confirm every `spawnManaged` caller awaits `exited` and, on exit, (a) classifies with `classifyExit`, (b) ends the execution in 876 with the typed reason, (c) emits the end notice. Fill any caller that doesn't (check `offline-launch.ts`). Map classifications to these end reasons:

| Situation | End reason |
|---|---|
| Exit 0 with a final report | `completed` |
| Exit 0 without a report | `exited-without-report` |
| Usage or quota message (harness failure messages in `sdk/src/ai-catalog/seed/harnesses/failure-messages.ts`) | `quota` with the reset time when known |
| Model or flag refused | `invalid-model` |
| Signed out | `auth` |
| Cancelled by `eight76 cancel` | `cancelled` |
| Kernel OOM | `oom` |
| Anything else non-zero or signal | `crash` with the exit code or signal |

### 2. Sweep (processes the daemon didn't spawn)
Every 30 s the daemon checks pid-registry entries it doesn't hold an `exited` promise for (adopted after a daemon restart; Claude sub-agent sessions registered by hooks) with `isProcessAlive`. A dead one is ended as `lost` with its last heartbeat time. Never end an execution whose process is alive. Keep the sweep cheap: no network call when nothing changed.

### 3. Board refresh
`fleet board` and `fleet status` first ask the local daemon (existing daemon request channel; add a `sweep` request) to run the sweep now and wait up to 2 s, then read the server board. If the daemon isn't running, print one line, `Local daemon not running; board may be stale.`, and continue.

### 4. Wait
`eight76 wait <id>` returns as soon as the execution has an end reason, printing it (and the reset time for `quota`). Keep the existing timeout as a fallback. Exit codes: 0 `completed`, 3 `quota`, 4 `invalid-model` or `auth`, 1 otherwise.

### 5. Model as given
In `resolveLaunchProfile`, when `target.model` is set, the resolved profile's `model` becomes exactly that value; the profile still supplies account, login, environment and harness. Before launch, refuse a model and effort pair the harness can't run (for example a model id that carries its own effort suffix plus `--effort`), with code `invalid-model` and a message naming both.

### 6. Orchestrator handle
`delegate --json` includes `executionId`, `pid`, `machine`, `confirmedAt` and `waitCommand`. Text output keeps the pid out of view. Add one line after the wait hint: `Check your workers at least every 5 minutes with eight76 wait or eight76 fleet board.`

## Tests (vitest, `--maxWorkers=1`, next to the changed files)
- Exit classification: one case per row of the table in 1.
- Sweep: dead adopted pid ends as `lost`; live pid untouched; no API call when nothing changed.
- Board refresh: sweep requested before the board read; daemon-down note.
- Wait: returns on end reason with the right exit code.
- Profile: `--profile X --model Y` launches Y; refused suffix-plus-effort pair.
Skip typechecks.

## Report
`plans/delegation-service/reports/11-process-tracking-and-exit-reasons.md`: changes per section, tests with results, anything left. Short.
