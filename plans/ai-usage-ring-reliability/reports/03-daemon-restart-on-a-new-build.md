# Daemon restart on a new build report

## Summary

The daemon restarts itself into a newly installed build when nothing would be lost, and `eight76 daemon restart` does the same on request. A build that does not run never replaces one that does.

## Changes

- **`self-restart.ts`:** after each tools refresh the daemon compares the running commit with the installed one. When they differ and it is idle, it records the attempt and starts a separate restart. It tries once for each commit.
- **`eight76 daemon restart`:** checks that the installed build runs, stops the daemon, then starts it. A failed stop does not start a second daemon, and a failed start is tried once more.
- **`eight76 --version`:** prints the package, version and commit. The restart uses it to check the build.
- **Refresh record:** `restartAttemptedSha` survives later refreshes, including failed ones.
- **Tools status:** recommends the restart command and says when the automatic restart did not take effect.

## What counts as idle

The daemon is busy while any of these holds, because a restart would lose the work:

- a delegation is being prepared
- a worker is starting
- a worker runs as the daemon's own child process, outside a systemd scope
- a heavy job is running or queued

A queued launch that waits for a slot or a dependency survives a restart, because the journal keeps it. So does a worker in its own scope. Heavy processes that the daemon only observes are not its work and do not hold a restart back.

## Changed files

- `.changeset/daemon-restart-new-build.md`
- `cli/README.md`
- `cli/src/cli.test.ts`
- `cli/src/cli.ts`
- `cli/src/daemon/commands.test.ts`
- `cli/src/daemon/commands.ts`
- `cli/src/daemon/engine.test.ts`
- `cli/src/daemon/engine.ts`
- `cli/src/daemon/index.ts`
- `cli/src/daemon/local-tools-refresh.test.ts`
- `cli/src/daemon/local-tools-refresh.ts`
- `cli/src/daemon/queue.test.ts`
- `cli/src/daemon/queue.ts`
- `cli/src/daemon/self-restart.test.ts`
- `cli/src/daemon/self-restart.ts`
- `cli/src/daemon/tools-status.test.ts`
- `cli/src/daemon/tools-status.ts`
- `cli/src/local-tools-paths.ts`

## Verification

Run on this phase's branch.

| Check | Result |
| --- | --- |
| `pnpm --dir cli exec vitest run src/daemon/self-restart.test.ts src/daemon/commands.test.ts src/daemon/local-tools-refresh.test.ts src/daemon/tools-status.test.ts src/daemon/service.test.ts` | 95 passed in 5 files |
| `pnpm --dir cli typecheck` | No errors |

## Deviations

- `--version` did not exist, so this phase adds it.
- Launches are tracked in `engine.ts`, not in `queue.ts` as the Brief says, so the idle check reads both.
- When the launcher is missing, `daemon restart` leaves the running daemon alone.

## Known limitations

- The build that is running today cannot restart itself. The runbook has one restart by hand.

## Follow-up actions

- Restart each daemon by hand once, as the runbook says.
