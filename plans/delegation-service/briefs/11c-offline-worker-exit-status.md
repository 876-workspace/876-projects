# Offline worker exit status

Issue: PROJ-281. Follows `11b-process-tracking-continued.md`; read its report, `plans/delegation-service/reports/11b-process-tracking-continued.md`, first. Do not commit.

## Problem

`eight76 delegate` without a reachable daemon launches an offline worker (`cli/src/daemon/offline-launch.ts`, `launchOffline`). The CLI spawns it detached with `spawnManaged` (`cli/src/daemon/processes.ts`) and returns. The exit code is recorded with `recordOfflineExit` only when the caller passed `--wait` and stayed until the exit (`offline-launch.ts`, the `Promise.race` on `spawned.exited`).

Without `--wait`, nobody holds the child. The daemon's periodic `syncOfflineExecutions` (`cli/src/daemon/offline-executions.ts`, called from `tickOffline` in `cli/src/daemon/index.ts`) later finds the pid dead and `record.exit` unset. It then reports `runtimeStatus: 'lost'`, so a worker that finished normally is shown as lost, and `eight76 wait` returns the `lost` reason.

The daemon cannot read the exit status of a process it did not spawn. Do not move spawning into the daemon.

## Change

Give every offline worker a durable exit-status file that the worker's own wrapper shell writes.

### 1. Exit file written by the wrapper

In `cli/src/daemon/processes.ts`:
- Add an optional `exitFile?: string` to `spawnManaged`'s input.
- When `exitFile` is set on Linux, build the wrapper so the shell runs the command as a child (not `exec`), waits for it and writes the status. Write it atomically: write to `<exitFile>.tmp`, then `mv` it to `<exitFile>`. Keep the existing `oom_score_adj` line and `exit 75` behaviour, and leave `managedCommand(command)` unchanged for callers that pass no exit file. Put the new shape in a separate function, `managedCommandWithExitFile(command, exitFile, platform)`.
  Shape:
  ```sh
  echo <adj> > /proc/self/oom_score_adj || exit 75
  "$@"; code=$?
  printf '%s\n' "$code" > "$EXIT_FILE.tmp" && mv -f "$EXIT_FILE.tmp" "$EXIT_FILE"
  exit "$code"
  ```
  Pass the exit file path as a positional argument or env var, never interpolated into the script text.
- Signals: a shell reports a child killed by a signal as `128 + n`. Record the number as it is; the reader turns `code > 128` into `{ code: null, signal: <name for code-128> }` with `os.constants.signals`.
- On other platforms, ignore `exitFile`, as `managedCommand` already does.

### 2. Path and record

- Exit file path: `<paths.runs>/<id>.exit`, next to `runLogPath(paths.runs, id)`. Add `runExitPath(runsDir, id)` beside `runLogPath` in `processes.ts`.
- `launchOffline` passes `exitFile: runExitPath(paths.runs, id)` to `spawnManaged`. The tmux `attach` path keeps its current behaviour; do not change it.

### 3. Reader in the sync

In `cli/src/daemon/offline-executions.ts`:
- Add `readExitFile(path): Promise<OfflineExecution['exit'] | null>`. Missing file means `null`. Trim, parse an integer, map it as in step 1, and return `null` for content that doesn't parse.
- In `syncExecution`, before computing `alive`: if `record.exit` is unset, read the exit file. If it exists, save it to the record with the existing `saveOfflineExecution`, which already runs under the session-state lock, so the rest of the function sees `record.exit` and reports `exited` with the code.
- Keep `lost` for a dead pid with no exit file.

### 4. Daemon tick

Check how often `tickOffline` runs in `cli/src/daemon/index.ts`. If it runs less often than the daemon sweep, also call `tickOffline()` from the sweep path, so an offline worker's end is reported within one sweep. Reuse the existing `offlineSync ??=` guard; add no second timer.

## Tests

- `processes.test.ts` (create it if missing): `managedCommandWithExitFile` writes `0` for `true`, `3` for `sh -c 'exit 3'`, and `137` for a process killed with SIGKILL. Use a temp dir. Linux only (`it.skipIf(process.platform !== 'linux')`).
- `offline-executions` tests: a record with a dead pid plus an exit file containing `0` syncs as `exited`, `exitCode: 0`. With no exit file it syncs as `lost`. `137` maps to `signal: 'SIGKILL'`, `exitCode: null`.
- `offline-launch.test.ts` has three failing tests (see the 11b report). Two delegate cases fail early because they have no calling session: give them a calling session in the test setup the same way other delegate tests do after Phase 2 (`02-launch-holds-and-calling-session.md`), and don't remove the check. The third expects an older error format: update the expectation to the current message.

Run with vitest `--maxWorkers=1`, unsetting `PROJECTS_*` and `XDG_RUNTIME_DIR` as the 11b report did:
`pnpm --filter @876/agent-runtime exec vitest run src/daemon/processes.test.ts src/daemon/offline-executions src/daemon/offline-launch.test.ts src/daemon/engine.test.ts src/daemon/exit-reasons.test.ts --maxWorkers=1`
All must pass. Skip typechecks; the orchestrator runs them.

## Out of scope

- Daemon-owned spawning.
- The tmux attach path.
- `cli/src/daemon/usage-*`, `sdk/`, `apps/`, `src/`: another worker is editing them in this worktree. Don't touch or revert them.

## Report

`plans/delegation-service/reports/11c-offline-worker-exit-status.md`, short: changes, test commands with their results, anything left.
