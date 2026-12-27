# Daemon restart with an installed service

## Summary

`eight76 daemon restart` now detects an active Linux systemd service and delegates the restart to `systemctl` instead of stopping the daemon and starting a second one. `checkBuild` still runs first, the command waits up to 15 seconds for the restarted daemon to answer, and the focused tests pass.

## Changes

- Added `runningServiceManager(runner, platform?)` in `cli/src/daemon/service.ts`. On Linux it checks `systemctl --user is-active eight76-daemon.service`, then `systemctl is-active eight76-daemon.service`, and returns `'user'`, `'system'`, or `null`. Missing `systemctl` and inactive or failing units return `null`.
- Added service detection to `restartDaemon`. For an active user or system unit it runs `systemctl [--user] restart eight76-daemon.service`, waits up to 15 seconds for `answers()`, and does not call `stop` or `start`.
- When `systemctl` refuses the restart, the command logs its stderr/stdout or error message, returns 1, and does not start another daemon.
- Wired `execRunner` and `env.platform` through the `commandDaemon` restart case.
- Added tests for user and system unit restarts, the no-unit fallback, refused restarts, macOS behavior, the 15-second timeout, and `checkBuild` running before service detection.

## How it works now

On Linux, `eight76 daemon restart` first runs `checkInstalledBuild` and leaves everything alone when the installed build does not run. Otherwise `runningServiceManager` asks `systemctl --user is-active eight76-daemon.service`, then `systemctl is-active eight76-daemon.service`, and returns `'user'`, `'system'`, or `null`.

When either unit is active, `restartDaemon` runs `systemctl [--user] restart eight76-daemon.service` and polls the daemon socket every 250 ms for up to 15 seconds. It returns 0 only after a ping answers. If `systemctl` refuses the restart, the command logs the service error and returns 1 without entering the manual start path. When no unit is active, or on macOS, the existing `stop` then `start` flow runs unchanged.

## Changed files

- `cli/src/daemon/service.ts`: adds Linux `runningServiceManager` detection for user and system units.
- `cli/src/daemon/service.test.ts`: tests user detection, system fallback, missing/inactive units, and non-Linux behavior.
- `cli/src/daemon/commands.ts`: restarts active services, waits for a ping, logs refused restarts, and preserves the old stop/start flow when no service is active.
- `cli/src/daemon/commands.test.ts`: covers user/system restarts, no-unit fallback, refused restarts, macOS fallback, the 15-second timeout, and `checkBuild` ordering.

## Verification

Ran from `/root/wt/pd-cli`.

| Check | Observed |
| --- | --- |
| `pnpm --dir cli exec vitest run src/daemon/commands src/daemon/service --maxWorkers=2` before implementation | observed: failed as expected; 2 test files failed, 9 tests failed (5 new restart cases and 4 missing `runningServiceManager` cases), and 57 tests passed (66 total). |
| `pnpm --dir cli exec vitest run src/daemon/commands src/daemon/service --maxWorkers=2` after implementation on the final tree | observed: passed; 2 test files and 66 tests passed in 65.16s. |
| `pnpm exec prettier --write cli/src/daemon/commands.ts cli/src/daemon/commands.test.ts cli/src/daemon/service.ts cli/src/daemon/service.test.ts` | observed: completed. Unrelated Prettier reflow in `cli/src/daemon/commands.ts` was reverted to keep the diff focused. |
| `git diff --check` | observed: passed; no whitespace errors. |

Not run: typechecks, lint, other test files, builds, or a live systemd restart. The Brief named only the focused vitest command.

876 workflows:

- observed: native 876 MCP tools were unavailable in this worker harness. Initial `projects_context` calls timed out at the default 12-second MCP timeout; retrying the local stdio MCP server with `PROJECTS_MCP_TOOL_TIMEOUT_MS=60000` succeeded and recorded the worker on the Brief.

## Deviations

None.

## Known limitations

- No live systemd service restart was run; the Brief forbids live service testing and the behavior is covered through the injected `ServiceRunner`.
- Typechecks, lint, the full test suite, and builds were not run because the Brief specified only the focused vitest command.
- macOS continues to use the existing stop/start flow, as required by the Brief.

## Follow-up actions

None for this Brief. The orchestrator can run the changed tests again and the lane typecheck as planned.
