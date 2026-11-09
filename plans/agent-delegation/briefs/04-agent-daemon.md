# Phase 04 — The agent daemon (`eight76 daemon`)

Report: `plans/agent-delegation/reports/04-agent-daemon-report.md`
Decisions: D04, D05, D06, D12. Depends on Phases 02 and 03. Size: L.

## Objective

A small, reliable, optional local service that knows within seconds when any registered agent process exits, owns the processes it launches, writes recovery reports with diff and scope, heartbeats live processes to the API, and serves local `wait`/`children`/`cancel`. Managed launching through `delegate` is wired in Phase 05; this phase builds the engine and its `launch` primitive.

## Current state (reuse, do not duplicate)

- Exit classification: `cli/src/end-reason.ts` (`USAGE_LIMIT`, `AUTH`, `PERMISSION` regexes, terminal-event parsing for Codex/agy/Claude stream JSON, `WorkerEnd` shape).
- Spawn/env helpers: `cli/src/launch.ts` — `defaultSpawn` (~527), `buildChildEnv` (~433), `CHILD_SCOPED_VARS`, `STRIPPED_ORCHESTRATOR_VARS`, `redactSecrets` (~142), `OUTPUT_TAIL_CHARS`, `exitCause` (~619), `probeHarnessVersion`, `probeProjectsMcp`, `runLaunchPreflight`. Move what the daemon needs into `cli/src/daemon/*` modules and make `launch.ts` import them from there (launch.ts is deleted in Phase 08; no duplicate copies).
- Detached supervisor pattern: `cli/src/supervisor.ts` (`startDetachedSupervisor`, IPC readiness) — read for ideas; the daemon replaces it.
- API client construction for CLI: `cli/src/projects.ts` (`createLaunchProjectsClient`, `resolveLaunchProjectsConfig`), credentials `cli/src/integration/credentials.ts` (`readCredentials`).
- Lineage/pid registry: `@876/projects/agent-lineage` (Phase 03).
- Runtime-binding/update, attempts, reports endpoints: Phase 02 (read its report for exact SDK method names).

## Design (implement as specified; record any deviation)

### Files and runtime layout

- Code: `cli/src/daemon/` — `paths.ts`, `server.ts`, `journal.ts`, `state.ts`, `watcher.ts`, `processes.ts`, `classify.ts`, `baseline.ts`, `recovery-report.ts`, `outbox.ts`, `api.ts` (thin wrapper over the SDK client with timeouts), `admission.ts`, `heartbeat.ts`, `index.ts` (`runDaemon(options)`), plus tests.
- Protocol types and client in the SDK so MCP can use them: `sdk/src/agent-daemon/protocol.ts`, `sdk/src/agent-daemon/client.ts` (export `@876/projects/agent-daemon`).
- Runtime dir `~/.876/daemon/` (0700): `daemon.sock` (0600), `daemon.lock` (pid + start time), `journal.jsonl`, `state.json` (snapshot), `outbox.jsonl`, `daemon.log` (rotate at 5 MB, keep 2), `runs/<executionId>.log` (worker stdout/stderr for managed launches; keep last 20 runs).
- Env: `PROJECTS_DAEMON=off` disables auto-start; `PROJECTS_DAEMON_DIR` overrides the runtime dir (tests).

### Protocol (JSON lines over the Unix socket)

Request `{ "id": string, "method": string, "params": object, "protocol": 1 }` → response `{ "id", "result" }` or `{ "id", "error": { "code", "message" } }`. Methods:

- `ping` → `{ version, protocol, pid, startedAt }`
- `status` → watched/managed processes, outbox depth, last API error, memory
- `watch.register` `{ pid, startTime, executionId?, nativeRef, cwd, briefId? }` (idempotent)
- `launch` `{ executionId, briefId?, command: string[], env: Record<string,string>, cwd, maxRuntimeMs?, after?: string[], minMemoryMb?, profile?: string }` → `{ accepted, state }` (Phase 05 builds the command; this phase executes it)
- `cancel` `{ executionId, reason? }`
- `children` `{ parentExecutionId? , parentNativeRef? }` → child summaries known locally (merge with API data when reachable)
- `events.next` `{ parentExecutionId?, executionId?, after?: number, timeoutMs }` → next terminal event (long-poll; ≤ 30 min)
- `shutdown`

### Auto-start

`ensureDaemon({ homeDir, cliEntry })` in the SDK client: try connect; on `ENOENT`/`ECONNREFUSED` spawn `process.execPath [cliEntry, 'daemon', 'run']` detached (`stdio: 'ignore'`, `unref`), retry connect for ≤ 2 s, return `null` on failure (fail open). Single instance: `daemon run` takes `daemon.lock` (exclusive create; stale when the recorded pid/start time is gone) and exits 0 if another live instance holds it. Callers: the SessionStart hook (after pid registration, fire-and-forget), CLI commands, MCP (via `eight76` on PATH, Phase 05).

### Watching (observed and managed)

- Sources: `watch.register` calls and a scan of `~/.876/pids/` every 10 s (so registration works even when the socket call failed).
- Poll every 2 s: `process.kill(pid, 0)` + start-time check (pid reuse). On first sight: record baseline (below), create/ensure the runtime binding (`authority: observed` unless the daemon launched it, `provider: 876-daemon`, `pid`, `hostId`) when an `executionId` is known (or becomes known via a later registry update), and set `runtimeStatus: running` (do not overwrite `connected` semantics: `connected` comes from the child itself).
- Heartbeat every 60 s for each live process with an execution: runtime-update `{ heartbeat: true }` (batched; skipped while the API is unreachable — outbox keeps only the latest heartbeat per execution).
- On exit: journal `process.exited` with code/signal (managed) or `unknown` (observed — the daemon is not the parent, so it cannot read the exit status; record `exitCode: null`). Then finalize (below).

### Managed processes (`launch`)

- Admission: if `MemAvailable` (from `/proc/meminfo`; `os.freemem()` fallback) < `minMemoryMb` (default 1500), keep the launch `queued`, recheck every 15 s, journal the wait; dependencies in `after` must all be terminal first.
- Spawn: `detached: true` (own process group), env = `buildChildEnv` + launch env, stdout/stderr to `runs/<executionId>.log` and an in-memory tail (`OUTPUT_TAIL_CHARS`); runtime-update `starting` with pid; register in the pid registry with the execution id.
- `maxRuntimeMs`: SIGTERM to the group, SIGKILL after 10 s; end reason `max-runtime` with detail "killed by maxRuntimeMs after N ms".
- `cancel`: same signals; end reason `interrupted` ("cancelled by orchestrator: <reason>"); runtime status `cancelled`.
- Startup window (default 240 s): if no `connected`/`running` signal from the child (poll the execution/binding from the API every 30 s during the window) the daemon does **not** kill; it journals `startup.unconfirmed` (Phase 06 turns it into a notice). If the process exits before ever connecting → `startup_failed`.
- Exit classification: build `WorkerEndInput` from code/signal/output tail/report result and use `end-reason.ts`; expose `classifyExit()` in `classify.ts`.

### Finalization (D06)

1. Wait up to 30 s (poll every 5 s) for a worker report on the execution (any `final`/`partial` report not written by the daemon).
2. If none: build the recovery report with `recovery-report.ts` (sections: Exit, Changes, Scope, Last activity, Checks, Next action; output tail ≤ 20 lines through `redactSecrets`; title "Recovery report (synthetic): <cause>"; `kind: recovery`; `status: partial` when changes exist else `failed`; `sourceRef: daemon:recovery:<executionId>`) and submit it.
3. runtime-update terminal status (`exited` / `startup_failed` / `cancelled`) with `exitCode`, `endReason`, `endDetail`, `scopeViolations`.
4. If the session is still open and the worker did not end it, end it with the classified outcome (the server finalization in Phase 02 also covers this; avoid double-ending: check first).
5. Journal `process.finalized`; remove the pid entry.

### Baseline, diff, scope (`baseline.ts`)

- At first sight/launch in a git work tree (`git rev-parse --show-toplevel`, 5 s timeouts): `HEAD`, `git status --porcelain=v1 -z`, and `git hash-object` for each dirty path → stored in the journal.
- At finalization: current status + hashes → changed paths = differing status or hash, minus unchanged pre-existing dirt; `git diff --stat <baseline HEAD>` limited to changed paths.
- Scope: Brief `scopePaths`/`forbiddenPaths` (fetch the Brief when `briefId` is known) matched with glob semantics (`**`, `*`). Use `path.matchesGlob` if available in Node 22 without a warning that breaks output; otherwise add `picomatch` (exact version) to `cli` — record the choice. Out-of-scope = changed paths not matching any scope path (when scopePaths is non-empty) or matching a forbidden path.
- Shared-tree warning when another live process (watched or managed) has the same git top-level.

### Journal, snapshot, outbox

- Journal events (append, fsync per write batch): `watch.registered`, `launch.requested`, `launch.queued`, `launch.spawned`, `startup.unconfirmed`, `process.exited`, `report.recovery_submitted`, `process.finalized`, `sync.failed`. On start: load `state.json`, replay the journal, re-check every live entry by pid + start time; entries whose process vanished while the daemon was down are finalized as `lost` (endReason `lost`, detail "process ended while the daemon was not running") with a recovery report. Compact journal into `state.json` when > 5 MB.
- Outbox: every API mutation goes through it with an idempotency key (`sourceRef` for reports, `(executionId, status)` for runtime updates); retry with exponential backoff 1 s → 60 s; drop entries older than 24 h with a `daemon.log` warning. Reads (reports, Brief) are direct with 3 s timeouts and fail open.

### CLI commands (`cli/src/cli.ts` + help text + `cli/README.md`)

- `eight76 daemon run` (foreground), `start` (ensure running, print pid), `stop` (`shutdown`), `status` (human + `--json`), `install` / `uninstall` (systemd user unit `~/.config/systemd/user/eight76-daemon.service` with `Restart=on-failure`, or launchd plist on macOS; **implement, test with a temp HOME, do not run on this host**).
- `eight76 wait [executionId] [--any] [--timeout <ms>] [--json]` → blocks on `events.next` (falls back to API polling every 5 s when the daemon is unavailable); prints one line `<executionId> <status> <endReason?> report=<reportId|none>`; exit 0 on event, 2 on timeout.
- `eight76 children [--json]` (parent = current session from env/pid registry or `--parent`), `eight76 cancel <executionId> [--reason]`.

### Hooks integration

SessionStart (Phase 03 code path): after pid registration, `ensureDaemon` fire-and-forget (no await beyond 300 ms) and `watch.register`. Respect `PROJECTS_DAEMON=off`.

### From the Phase 03 review

The SessionEnd hook (`cli/src/integration/hook-run.ts`, case `session-end`, `api.recover`) writes a hook recovery report for every child that ends without one. Once the daemon exists, D06 says the daemon's report wins: skip the hook's `recover` call when the daemon is running and watches this session's harness pid (ask the daemon over the socket, ≤ 300 ms; fall back to the hook report when the daemon is unreachable).

## Agent-facing text (install verbatim)

Recovery report title, summary, body and next-action table (`plans/agent-delegation/guidance/runtime-text.md` §6 "Daemon"; `{causeText}` values from §5); `eight76 wait` / `eight76 children` output lines (§4); daemon warnings (§7).

## Scope paths

`cli/src/daemon/**` (new), `sdk/src/agent-daemon/**` (new) + `sdk/package.json` export, `cli/src/cli.ts`, `cli/src/launch.ts` (only to import moved helpers), `cli/src/end-reason.ts` (move/expose only), `cli/src/integration/hook-run.ts` (daemon hook-in only), `cli/README.md`, `cli/package.json` (only if a glob dependency is needed).

Forbidden: API changes (list needs in the report), MCP tools (Phase 05), guidance.

## Tests

- Unit: protocol framing; journal replay and compaction; admission with injected meminfo; classify (reuse end-reason fixtures + max-runtime/cancel); baseline/diff/scope on a temp git repo (pre-existing dirt excluded, forbidden hit, shared-tree warning); recovery report text (never contains "passed"; secrets redacted).
- Integration (temp `PROJECTS_DAEMON_DIR`/HOME, mocked API client): register a `sleep 30` child → kill it → exit detected ≤ 4 s → recovery report submitted → terminal runtime-update; managed `launch` of a fake worker script that exits 0 without a report; `maxRuntimeMs` kill; `cancel`; daemon restart while a watched process dies → `lost`; second `daemon run` exits because the lock is held; API down → outbox retries then delivers.
- CLI typecheck (try once); run the daemon tests.

## Acceptance

- Killing a watched process yields a terminal runtime update and (when no worker report) a recovery report within 35 s, without any orchestrator action.
- The daemon never blocks or denies anything; with `PROJECTS_DAEMON=off` or the daemon dead, hooks and CLI still work.
- Idle daemon RSS < 80 MB (measure with `ps -o rss`).
