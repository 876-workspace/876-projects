# Daemon restart on a new build

Issue: PROJ-1178 · Report: `plans/ai-usage-ring-reliability/reports/03-daemon-restart-on-a-new-build.md`

## Objective

A machine's daemon runs the build that is installed, without a person restarting it and without interrupting work. Follow D05.

## Scope

- `cli/src/daemon/commands.ts`, `local-tools-refresh.ts`, `tools-status.ts`, `index.ts`, `queue.ts` and their tests
- A new `cli/src/daemon/self-restart.ts` and test

## Requirements

### 1. `eight76 daemon restart`

`runDaemonCommand` in `commands.ts` has `run`, `start` and `stop` cases. Move the bodies of `start` and `stop` into functions in the same file and add `restart`:

1. Check that the installed build runs: start the launcher with a command that needs no daemon, such as `--version`, with a 10 s limit. If it fails, log the reason, leave the running daemon alone and return 1.
2. Stop. If stop returns non-zero, print its message and return that code.
3. Start. If it fails, wait 2 s and try once more. Log a second failure to the daemon log and return its code.

On Linux with the systemd user unit installed, `start` already prefers `systemctl --user start`. Check `service.ts`: the unit uses `KillMode=process`, so workers in their own scopes survive. Do not change that. If the unit has an automatic restart policy, make sure stop followed by start cannot leave two daemons; the lock file already refuses a second one, so cover it with a test.

Add `restart` to the command's help text.

### 2. When to restart

Create `self-restart.ts`:

```ts
export type SelfRestartDeps = {
  runningCommit: string
  installedCommit: () => Promise<string | null>
  isIdle: () => boolean
  attempted: () => Promise<string | null>
  recordAttempt: (commit: string) => Promise<void>
  spawnRestart: () => void
  log: (message: string) => void
}
export type SelfRestartOutcome =
  | 'current' | 'unknown' | 'busy' | 'already-tried' | 'restarting'
export async function maybeRestart(deps: SelfRestartDeps): Promise<SelfRestartOutcome>
```

| Condition, checked in this order | Outcome |
| --- | --- |
| Running commit is `unknown` or the installed commit is `null` | `unknown` |
| They match (reuse `same` from `tools-status.ts`; export it) | `current` |
| The installed commit was already tried | `already-tried`, logged once |
| Not idle | `busy` |
| Otherwise | record the attempt, then `spawnRestart()`, `restarting` |

Record the attempt before spawning, so a restart that fails cannot loop. Store it as `restartAttemptedSha: string | null` in `LocalToolsRefreshRecord`, add it to `emptyRefreshRecord`, and keep it when `check()` writes a new record. Every existing write of that record builds the object field by field, so check each one.

The installed commit comes from the same place `tools-status.ts` gets `installed`. Find its loader and reuse it.

### 3. Idle

Idle means that no worker launch is starting, and no heavy job is running or waiting. A worker that is already running in its own scope does not count, because it survives a restart. Confirm that in `queue.ts` and `daemon/index.ts` (`workerScopes`, `heavy.stop()`): if a running worker is a direct child without a scope on this platform, the daemon is not idle while it runs. Add one method to the queue, `hasActiveStarts()`, or reuse an existing one, and write what you found in the report.

### 4. Spawning

`spawnRestart` starts the installed launcher (`launcher` in `RefreshDeps`, `~/.local/bin/eight76`) with `['daemon', 'restart']`, `detached: true`, output appended to the daemon log file, then `unref()`. Use `cleanDaemonEnv` for the environment, as `ensureDaemon` does in `sdk/src/agent-daemon/client.ts:171`. Skip the restart when the launcher does not exist, and log it.

### 5. Wiring

Call `maybeRestart` at the end of every tick of `startLocalToolsRefresh`, whatever `check()` returned. This covers a build made by hand and a daemon that was busy last time. Do not call it after `stop()` has begun.

### 6. Status

In `tools-status.ts:59`, recommend `eight76 daemon restart` instead of `eight76 daemon stop && eight76 daemon start`. When the installed commit equals `restartAttemptedSha` and the running commit still differs, add the line `automatic restart did not take effect; see daemon.log`.

## Constraints

- Tests never start a real daemon, call systemd or spawn the launcher. Inject everything.
- Never signal or stop a worker process.

## Out of scope

Changes to how tools are built or how often `main` is checked.

## Verification

- `self-restart.test.ts`: each row of the table in step 2, that the attempt is recorded before the spawn, and that a second call for the same commit does not spawn.
- `commands.test.ts`: restart runs stop then start; a build that does not run stops nothing; a failed stop does not start; a failed start is tried once more.
- `local-tools-refresh.test.ts`: `restartAttemptedSha` survives a refresh and a failed refresh.
- `tools-status.test.ts`: the new recommendation and the new line.

```bash
pnpm --dir cli exec vitest run src/daemon/self-restart.test.ts src/daemon/commands.test.ts src/daemon/local-tools-refresh.test.ts src/daemon/tools-status.test.ts src/daemon/service.test.ts
pnpm --dir cli typecheck
```

## Deliverables

- The code and tests above
- The report, with what counts as idle and why
