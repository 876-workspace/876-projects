# Daemon restart with an installed service

Issue: PROJ-1430. Report: `reports/16-daemon-restart-with-an-installed-service.md`

## Objective

`eight76 daemon restart` restarts the installed service and leaves one daemon.

## Scope

- `cli/src/daemon/commands.ts`: only the case `restart` and `restartDaemon`
- `cli/src/daemon/service.ts`
- the test file beside each of them

## Current code

- `restartDaemon` stops the daemon and starts a new one with `startDaemon`. When systemd runs the daemon with `Restart=always`, systemd starts one too, so two run.
- `service.ts` calls `systemctl --user` with `SYSTEMD_UNIT` and has a `runner` that tests replace.
- On the fleet machines the unit `eight76-daemon.service` is a system unit, not a user unit.

## Requirements

1. Add `runningServiceManager(runner)` to `service.ts`. It asks `systemctl --user is-active <unit>`, then `systemctl is-active <unit>`, and answers "user", "system" or null. A missing `systemctl` or a failure counts as null. It asks only on Linux.
2. With "user" or "system", `restart` runs `systemctl [--user] restart <unit>`, waits until the daemon answers a ping, for at most 15 seconds, and does not call `stop` or `start`.
3. With null, everything stays as today, also on macOS.
4. `checkBuild` still runs first.
5. When systemctl refuses the restart, log its text and return 1. Do not start a second daemon.

## Tests to write

- User unit active: one `restart` with `--user`, and no stop or start.
- System unit active: one `restart` without `--user`.
- No unit: stop and start, as today.
- The restart is refused: 1, and no start.

## Verification

`pnpm --dir cli exec vitest run src/daemon/commands src/daemon/service --maxWorkers=2`. Read `guidance/worker-rules.md` of this plan first.
