# One agent service and passing command-line tests

Issues: PROJ-1448, PROJ-1447. Brief: `impbrf_01a2b446123f73e1aadbd520d04badfb`.

## Summary

- A command that finds no daemon now starts the installed systemd unit and waits for it. It starts its own process only with no unit, with `PROJECTS_DAEMON_DIR` set, or with systemd unreachable.
- A service that finds the lock held ends once. `eight76 doctor` names the daemon outside the unit and `eight76 daemon restart` repairs it.
- `eight76 setup` rewrites an old unit.
- The MCP leak check counts only daemons the test's own processes started.
- The six failing tests pass with a launched session's variables present.

## Cause

- Two daemons: only `eight76 daemon start` tried the unit (`cli/src/daemon/commands.ts:184` before this change). Hooks, `delegate`, `run` and MCP went through `ensureDaemon` (`sdk/src/agent-daemon/client.ts:146` before), which always spawned a process.
- Restart loop: `daemon run` returned 0 when the lock was held (`cli/src/daemon/commands.ts:385` before) and the unit has `Restart=always` (`cli/src/daemon/service.ts:50` before).
- Leak check: `mcp/src/test-support/no-leaked-daemon.ts` listed every daemon in `/proc`.
- Four preflight tests: the test did not clear `CLAUDE_CONFIG_DIR`, so `checkInstallMcpTools` (`cli/src/daemon/preflight.ts`, the `claude` branch) read the machine's real Claude config instead of the temporary home. The code is right: a worker inherits that variable.
- Two hook lineage tests: the test did not clear `REX_BLOCK`, which the hook passes to the daemon (`cli/src/daemon/hook.ts`, `watchWithDaemon`). The daemon then follows the Rex block, not the harness process (`cli/src/daemon/index.ts`, `watch.register`). The code is right.

## Decisions

- **Lock held:** the daemon exits with code 75 and the unit names it in `RestartPreventExitStatus`. The service does not take over on its own when the other daemon ends; `doctor` says how. systemd shows the unit as failed until then.
- **Reachability:** `systemctl --user show` decides whether systemd can be reached. If it can and the start then fails, no copy is spawned.
- **Setup:** an installed unit keeps its command and `PATH`; every other line is replaced. Drop-in files are untouched. The service is not restarted.

## Changes

- `sdk/src/agent-daemon/client.ts`, `protocol.ts`: unit start in `ensureDaemon`, shared unit name, path and exit code. No retry spawn on exit 75.
- `cli/src/daemon/commands.ts`: removed its own unit start; `run` exits 75. `index.ts`: comment.
- `cli/src/daemon/service.ts`: new unit line, `updateService`, `daemonOutsideUnit`.
- `cli/src/integration/commands.ts` (setup), `doctor.ts`.
- `mcp/src/test-support/no-leaked-daemon.ts`: processes carry `EIGHT76_TEST_TREE`.
- Tests: `client.test.ts`, `service.test.ts`, `commands.test.ts`, `preflight.test.ts`, `hook-lineage.test.ts`, `no-leaked-daemon.test.ts`.
- `.changeset/one-agent-service.md`.
- Outside the listed Scope: the two SDK files, because that is where clients start a daemon. `hook-run.ts` and `rex-client.ts` needed no change.

## Checks

All with `NODE_OPTIONS=--max-old-space-size=8192`.

- `sdk`: `vitest run src/agent-daemon/client.test.ts`: 12 passed.
- `cli`: `vitest run` on `service`, `commands`, `preflight`, `hook-lineage`, `doctor`, `setup`, `integration` and `heavy` tests: 279 passed in 8 files.
- `mcp`: `vitest run` on `no-leaked-daemon`, `delegate-tools`, `gateway/security`: 83 passed, with a daemon running on the machine.
- `pnpm typecheck` in `sdk`, `cli`, `mcp`: exit 0.
- `eslint` on changed files: `mcp` and `sdk` clean. `cli` reports 3 errors in `daemon/index.ts` and 2 warnings, all on lines this work did not change.
- Prettier: `cli/src/daemon/commands.ts` and `cli/src/integration/commands.ts` were already unformatted at HEAD and were not reformatted.

## Not run

Full suites, `eight76 check --changed`, builds and any live check. So "every test of `cli` and `mcp`" is not verified beyond the files above.

## Limitations

- macOS: launchd `KeepAlive` still restarts a service that finds the lock held.
- A machine gets the new unit only when `eight76 setup` runs with a harness selected or detected.

## For the release

Read on powerhouse, nothing changed: the unit is inactive (stopped 21:22:58) and pid 2799275, started 19:09:09 in `eight76-daemon-488310a9.scope`, holds the lock. After the build is installed, run `eight76 setup`, then `eight76 daemon restart`.
