# Phase 04 report — The agent daemon (`eight76 daemon`)

Status: complete (with the deviations listed below)
Worker: Claude Code / Sonnet 5.5 / default effort
Started: 2026-11-08 Ended: 2026-11-08

## Summary

`eight76 daemon` now exists: a local service on a Unix socket that watches registered agent processes, runs managed launches, finalizes every exit (recovery report with diff and scope, terminal runtime update, session end), heartbeats live processes and serves `wait`/`children`/`cancel`. It survives restarts (journal replay, `lost` finalization) and an unreachable API (outbox with backoff). Hooks start it fire-and-forget at SessionStart, register the session with it, and the SessionEnd hook skips its own recovery report when the daemon watches the harness pid. The daemon ships as its own bundle (`dist/daemon.js`) because the full SDK client alone costs about 140 MB of resident memory; idle RSS measured 64-69 MB.

## Changes

| Path | Change |
| ---- | ------ |
| sdk/src/agent-daemon/{protocol,client,format,http-api,index}.ts (+ tests) | Protocol types, `daemonPaths`, framing, socket client, `ensureDaemon`, status-line formatters, lean fetch API for the daemon; export `@876/projects/agent-daemon` |
| sdk/package.json, sdk/public-exports.json | `./agent-daemon` export (node utilities) |
| cli/src/daemon/state.ts, journal.ts | Entry model, event reducer, journal with fsync, replay, compaction at 5 MB |
| cli/src/daemon/engine.ts | Watch/launch/admission/exit/finalize/event logic |
| cli/src/daemon/index.ts, lock.ts, server.ts | `runDaemon`, logger with rotation, single-instance lock, socket server |
| cli/src/daemon/{baseline,classify,recovery-report,outbox,api,admission,heartbeat,processes,watcher}.ts | As in the brief |
| cli/src/daemon/{commands,service,hook,main}.ts | `daemon` / `wait` / `children` / `cancel` commands, systemd/launchd install, hook helpers, bundle entry |
| cli/src/daemon/{child-env,redact}.ts | Moved from `launch.ts`: `buildChildEnv`, `CHILD_SCOPED_VARS`, `STRIPPED_ORCHESTRATOR_VARS`, `MANAGED_TELEMETRY_VARS`, `redactSecrets` |
| cli/src/launch.ts, index.ts, launch.test.ts, launch-hardening.test.ts | Import the moved helpers (no re-exports) |
| cli/src/cli.ts | `daemon`, `wait`, `children`, `cancel` groups and usage lines |
| cli/src/integration/hook-run.ts | `startDaemonForHook` after pid registration, `watchWithDaemon` at end of SessionStart, SessionEnd skips `api.recover` when the daemon watches the pid |
| cli/src/integration/credentials.ts, hook-client.ts, connect.test.ts | `createConnectServiceCredential` moved to credentials.ts so the daemon bundle does not load the SDK client |
| cli/tsup.config.ts | Second self-contained build for `dist/daemon.js` (no chunk sharing) |
| cli/vitest.config.ts | `PROJECTS_DAEMON=off` for tests so hooks never spawn a daemon |
| cli/README.md | Agent daemon section |
| cli/src/daemon/*.test.ts, integration/hook-lineage.test.ts | Tests |

## Contracts added or changed

- Socket `~/.876/daemon/daemon.sock` (0600), JSON lines, `protocol: 1`. Methods `ping`, `status`, `watch.register`, `launch`, `cancel`, `children`, `events.next`, `shutdown`, exactly as in the brief, plus: `watch.register` and `launch` take optional `parentExecutionId`; `launch` returns `warnings: string[]`; `status` returns `{ processes, outboxDepth, lastApiError, memoryRssMb }`.
- SDK `@876/projects/agent-daemon`: `daemonPaths`, `createDaemonClient(socket).call`, `ensureDaemon({ homeDir, daemonEntry, env? })` (fails open to `null`), `createDaemonHttpApi`, `DAEMON_ENDPOINTS`, `formatChildLines`/`childStatusOf`/`formatWaitLine`/`formatWaitTimeout`/`formatDuration`.
- CLI: `eight76 daemon <run|start|stop|status [--json]|install|uninstall>`, `eight76 wait <executionId> | --any [--timeout <ms>] [--json]` (exit 0 event, 2 timeout), `eight76 children [--parent <id>] [--json]`, `eight76 cancel <executionId> [--reason]`.
- Env: `PROJECTS_DAEMON=off`, `PROJECTS_DAEMON_DIR`. Files in the runtime dir: `daemon.sock`, `daemon.lock`, `journal.jsonl`, `state.json`, `outbox.jsonl`, `daemon.log` (+ `.1`, `.2`), `runs/<executionId>.log` (last 20).
- Build output: `dist/daemon.js` (the service entry point; `ensureDaemon` and the systemd/launchd units run it).
- API calls the daemon makes: `POST .../runtime-binding`, `POST .../runtime-update`, `POST .../executions/:id/reports`, `POST .../agent-sessions/:id/end`; reads of agent session, execution reports and Brief. No API changes.

## Decisions taken during implementation

- **Separate daemon bundle and lean API (deviation).** Loading `createProjectsClient` costs ~140 MB RSS (zod schemas at import), `cli.js` alone idles at ~190 MB. To meet < 80 MB the daemon talks to the 7 endpoints through `createDaemonHttpApi` (SDK, `sendClientRequest`, no zod) and is bundled without chunk sharing as `dist/daemon.js`. Consequence: `ensureDaemon` takes `daemonEntry` (sibling `daemon.js` of the CLI entry), not `cliEntry`+`daemon run`; `eight76 daemon run` through `cli.js` still works but is heavy (foreground use only). The brief's `api.ts` "thin wrapper over the SDK client" became a thin wrapper over this lean API.
- `paths.ts` is not a CLI file: `daemonPaths` lives in the SDK protocol module because the SDK client needs the socket path (one implementation). The engine is in `engine.ts`; `index.ts` holds `runDaemon`.
- **End reason `canceled`, not `interrupted`:** the SDK enum has no `interrupted`; detail is "cancelled by orchestrator: <reason>" as specified.
- **Recovery report only for workers** (managed, or has a parent execution or a Brief). A root interactive session ending gets the runtime update and session end but no report and no 30 s wait.
- **`startup_failed` only for managed processes** that never showed `connected`/`running` (and filed no report). Watched processes end as `exited`.
- **Status `failed` of the recovery report** is `status: final, result: failed` (report status only allows partial/final).
- Observed exits record `exitCode: null` and are classified like a clean exit without report (`exited-without-report`), because the daemon has no failure evidence.
- Journal never stores a launch `env` (delegation tokens); a queued launch that survives a daemon restart is finalized as `lost` ("The queued launch did not start before the daemon stopped.").
- Pid registry: the daemon does not write registry entries for managed launches (a `PidEntry` needs a harness native ref that is unknown at spawn); the child's own SessionStart hook registers itself with `PROJECTS_EXECUTION_ID`. It removes the entry for the pid it watched on finalization.
- `events.next` without `after`: an execution wait starts at 0; a parent-wide wait continues after the last event that parent-wide wait returned in this daemon run (in-memory cursor). `eight76 wait` requires an id or `--any`.
- Scope matching: a Brief path matches the exact file, a directory prefix, or `path.matchesGlob` (Node 22.23, no warning printed). No `picomatch` dependency.
- Recovery next-action text: `{resetTime}` is not known to the daemon, so the usage-limit text reads "Wait until the quota resets for this route, …" (see Not done). `causeText` for `permission-denied` and other reasons not in the guidance table falls back to "exited with code N" / "exited".
- Session end summary when the daemon ends a session uses `formatEndReason(...)` (existing SDK helper) or "Process ended".
- The mid-run stale-build warning printed by `cli.js` is untouched.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `cd cli && tsc --noEmit` (max-old-space 2400) | 0 errors (rerun after the final edits) | observed |
| `cd cli && pnpm exec vitest run` | 34 files, 462 tests passed (includes 12 daemon integration tests: kill detection + recovery report, observed bind, managed exit-0 without report, startup_failed, maxRuntimeMs, cancel, `after` dependency, memory queue, restart -> lost, second instance exits, outbox retry, shared-tree warning) | observed |
| `pnpm --filter @876/projects exec vitest run src/agent-daemon src/boundaries.test.ts src/agent-lineage.test.ts` | 5 files, 33 tests passed | observed |
| `pnpm exec eslint` on all changed/new cli and sdk/agent-daemon files | 0 errors, 0 warnings | observed |
| `AGENT_TOOLS_DTS=0 pnpm exec tsup` then daemon idle RSS: `ps -o rss= -p <pid>` after 4 s and 16 s | 68,936 KB and 64,168 KB (< 80 MB); second `node dist/daemon.js` exits 0; `daemon stop` removes socket and lock | observed |
| `node dist/cli.js daemon run` idle RSS | ~187 MB (loads the whole CLI bundle) | observed |
| `eight76 daemon install` / `uninstall` | unit and plist content tested with a temp HOME and a fake runner; not run for real | not run (by instruction) |
| sdk `tsc --noEmit` | types not checked on this host (CLI tsc compiles the SDK sources it imports, including agent-daemon) | not run |
| Manual live check of hook auto-start in a real harness session | | not run |

## Out-of-scope edits

- cli/tsup.config.ts — second build for the daemon bundle (memory target).
- cli/vitest.config.ts — `PROJECTS_DAEMON=off` so tests never spawn a daemon.
- cli/src/index.ts — import path of `buildChildEnv` after the move.
- cli/src/integration/credentials.ts, hook-client.ts, connect.test.ts — `createConnectServiceCredential` moved (daemon bundle must not import `hook-client.ts`, which builds the full SDK client).
- cli/src/launch.test.ts, launch-hardening.test.ts — imports of the moved helpers.
- sdk/public-exports.json — classify the new export.

## Not done / remaining work

- `TODO(guidance)`: recovery next action for quota limits needs a `{resetTime}` source; the daemon does not know it (Phase 05/13 route health could supply it). Also no guidance text for `permission-denied` cause/next action and for the session-end summary the daemon writes.
- `{harness}` in the "not logged in" next action is the native-ref harness, else the launch `profile`, else the command name.
- `Brief {briefKey}` / task id in `eight76 children` lines use the Brief id and execution id (the session payload has no Brief key); review state is always "not reviewed" and route-suspended is not shown. Phase 05 `delegation_status` should reuse `childStatusOf`/`formatChildLines` and extend them.
- Phase 05: managed launches must pass `parentExecutionId` to `launch`; the delegation token renewal warning (guidance §7) is Phase 05.
- The `startup.unconfirmed` journal event exists; the notice that reads it is Phase 06.
- Orchestrator: install/enable the daemon (`eight76 daemon install`), rebuild (`pnpm agent-tools:build` must also produce `dist/daemon.js`; the root script was not changed, tsup now does it).

## Notes for later phases

- Reuse: `ensureDaemon`, `createDaemonClient`, `daemonPaths` (SDK); `childStatusOf`, `formatChildLines`, `formatWaitLine`, `formatWaitTimeout`; `classifyExit`, `buildRecoveryReport`, `checkScope`, `changesSince` (CLI daemon).
- `DaemonProcessSummary.phase` is `queued|running|exited|finalized`; terminal events carry a monotonically increasing `seq`.
- Engine test fixture: `runDaemon({ homeDir, env: { PROJECTS_DAEMON_DIR }, api: () => fake, timing, readMeminfo })` in `cli/src/daemon/daemon.integration.test.ts`.
- Hooks merge `process.env` with the hook env for daemon decisions; tests rely on `PROJECTS_DAEMON=off` from vitest config.

## Orchestrator review

Verdict: **accepted** (2026-11-08). Decisions: the separate `dist/daemon.js` bundle and `daemonEntry` are accepted (keeps idle RSS at 64–69 MB); recovery reports only for worker processes is accepted; the missing texts are now in `guidance/runtime-text.md` §8. Checks (observed): `pnpm --filter @876/agent-runtime test` → 461/462 (the `cancels a managed worker` integration test failed once under full-suite load, then passed 12/12 twice on its own; watch for flakiness in 11a); `pnpm agent-tools:build` → ok.
