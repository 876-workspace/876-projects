# D04 — A small local agent daemon owns process facts

Status: accepted (2026-11-08). The user asked for "something maybe a small service if you think it's reliable".

## Context

Liveness was inferred from server activity (active < 2 min, idle < 15 min, auto-end after 1 h) and by the orchestrator scraping processes; a worker was reported running 35 minutes after it ended, and a quota exhaustion went unnoticed for 82 minutes. The per-launch detached supervisor (`cli/src/supervisor.ts`) only exists for launcher-started workers.

## Decision

`eight76 daemon` — one per user per host, Unix socket `~/.876/daemon/daemon.sock` (0600), state under `~/.876/daemon/`. It:

- launches managed workers in their own process group and owns them (cancel, `maxRuntimeMs`);
- watches every pid registered in `~/.876/pids/` (observed sessions) every 2 s and heartbeats live ones to the API every 60 s;
- classifies exits (reusing `cli/src/end-reason.ts`), writes recovery reports with diff and scope (D06), records route health (D13);
- serves local `wait`/`events` long-polls and `children`;
- keeps an append-only journal and an outbox to the API (retry with backoff, idempotent keys).

Auto-started (detached) by the SessionStart hook, the MCP and the CLI when the socket is absent, unless `PROJECTS_DAEMON=off`. Optional `eight76 daemon install` (systemd user unit / launchd agent).

## Reliability rules

Fail open (callers fall back to the API); no build steps; no model calls; bounded timeouts on every external call; journal before acting; idempotent restart (re-adopt live pids by start time, mark vanished ones `lost`); small memory footprint (target < 80 MB RSS); single instance via lock file.

## Consequences

- Replaces `supervisor.ts`/`dispatch-supervisor.ts` (removed in Phase 08 after their reusable parts move).
- It is Community code; Hosted features switch on server capabilities (D14).
