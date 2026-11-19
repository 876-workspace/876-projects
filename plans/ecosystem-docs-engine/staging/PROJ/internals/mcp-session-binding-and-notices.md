---
title: MCP session binding, build currency, and orchestrator notices
summary: Process-ancestry attachment, subagent reuse, client version gating, on-demand guidance caching, and exactly-once notice delivery in MCP and hooks.
layer: internals
kind: architecture
sources:
  - cli/src/integration/hook-run.ts
  - cli/src/integration/hook-notices.ts
  - cli/src/daemon/notices.ts
  - mcp/src/live-guidance.ts
  - mcp/src/notice-appender.ts
  - mcp/src/build-info.ts
  - mcp/src/server.ts
replaces:
  - /root/projects/876-projects/docs/projects/mcp-agent-guide.md
---

# MCP session binding, build currency, and orchestrator notices

This page documents the runtime wiring that attaches harness hooks and MCP calls to the right `Execution`, validates MCP build currency, refreshes live guidance, and delivers orchestrator notices exactly once.

## Native-session identity and PID registry

SessionStart resolves execution identity strictly in order (ignoring self-references):

1. `PROJECTS_EXECUTION_ID` (managed execution).
2. `PROJECTS_PARENT_SESSION` (an `agex_...` execution ID or `<harness>:<nativeSessionId>[#<agentId>]`).
3. Nearest registered ancestor process in `~/.876/pids/<pid>.json`.

Before any network call, hooks register the harness process in `~/.876/pids/<pid>.json` with its OS process start time (`/proc` on Linux, `ps` on macOS) to defeat PID reuse, removing the file on SessionEnd. Claude Code SessionStart also appends `export PROJECTS_PARENT_SESSION=claude-code:<session_id>` once to `CLAUDE_ENV_FILE` so subsequent Bash children inherit parent lineage; `PROJECTS_BRIEF_ID` propagates the assignment.

- **Shared serialized binding:** MCP reuses a hook-created session only when the host supplies native transport identity (`_meta.threadId` or native session env) or matches a registered harness ancestor — never by guessing from title, model, or `cwd`. Only a root `projects_session start` (no `parent`) binds or replaces the native-session binding; child starts never overwrite it.
- **Claude SubagentStart reuse:** When a Claude Code `SubagentStart` hook fires, it reuses an open `worker` child of the bound root session started within the last **5 minutes** that is not already bound to another native subagent (oldest wins, tie-breaking by ID) instead of spawning a duplicate child Execution.

## MCP build currency and `426` enforcement

`mcp/tsup.config.ts` and `mcp/src/build-info.ts` stamp the built git commit into `dist/.build-revision` and send three headers on every SDK API request:

- `x-projects-client: projects-mcp/<version>+<sha>`
- `x-projects-client-revision`
- `x-projects-client-version`

When the API sets `PROJECTS_MIN_CLIENT_VERSION` or `PROJECTS_MIN_CLIENT_REVISION`, outdated clients receive HTTP `426` (`projects/client-outdated`) carrying `{ minimum, received }` (requests omitting client headers are never blocked). MCP maps both `projects/client-outdated` and response schema validation errors (`projects/invalid-response`) to an actionable rebuild prompt. `scripts/876-projects-mcp` builds from a clean checkout (`PROJECTS_MCP_SOURCE`, `PROJECTS_MCP_CHECKOUT`, or `~/.cache/876-projects-mcp/checkout`), writes `.mcp-builds/current/REVISION`, and auto-rebuilds when `HEAD` advances; `eight76 mcp doctor` / `876-projects-mcp --doctor` compares the built revision against `origin/main` and the API minimum.

## Live guidance cache and troubleshooting cards

`mcp/src/live-guidance.ts` (wired in `mcp/src/server.ts`) refreshes without background timers:

- **On-demand polling (`CHECK_INTERVAL_MS = 60_000`):** On the first tool call and at most once every 60 seconds during active calls, reads `GET /v1/organizations/:id/guidance/version`. When the version advances, drops cached resolutions and bodies and re-resolves.
- **Bounded caches (`MAX_TRACKED = 200`):** Keyed by API URL and organization. Cached bodies are served only after a fresh server resolution for the same organization. Guidance never alters tool schemas or authorization.
- **Update notice:** Appends `Guidance updated: <slugs>. Call projects_read resource guidance with <slug> to read.` once per applicable change.
- **Troubleshooting cards:** On tool errors, resolves matching `troubleshooting` artifacts by `toolName` and `errorCode`, appending at most one card per `(session, revision)` while preserving original error text/code and recording failure class (`invalid-input`, `unauthorized`, `unavailable`, `missing-context`, `client-outdated`, `server-error`) in `_meta['projects/failure']`.
- **Degraded mode:** If version or resolution fails, keeps the bundled charter and appends `Guidance could not be verified; using bundled defaults.` once per session.

## Orchestrator notices (exactly-once delivery)

The API writes `ExecutionNotice` records on child lifecycle events (connected, exited, lost, report filed, access requested, out-of-scope, startup unconfirmed) and route suspension/restoration (`GET /delivery/executions/:id/notices?unseen=1`, `POST .../notices/seen`).

- **MCP path (`mcp/src/notice-appender.ts`):** Polls at most every `NOTICE_CHECK_INTERVAL_MS = 15_000` (and immediately after `delegate*` or `session*` calls) with `NOTICE_FETCH_TIMEOUT_MS = 1_500`. Appends one `876 notices:` block capped at 5 lines plus `(+n more: call projects_read resource delegation)` without altering tool payloads or errors.
- **Hook path (`cli/src/integration/hook-notices.ts`, `cli/src/daemon/notices.ts`):** Active for sessions with open subagents or delegation in the last 24 hours. Queries the local daemon (`notices.unseen`, 10 s cache) first, then the API within 1.5 s, failing open. Injects as `additionalContext` on Claude Code (plus a single continuation at `Stop`) and post-tool on Gemini CLI and Cursor.
- **Exactly-once claim:** Whichever path marks a notice seen first displays it; hooks suppress display if their `seen` call did not win the claim.

{% used-by targets=["how-to:PROJ/agent-sessions-and-mcp", "architecture:PROJ/agent-guidance-and-card-delivery"] %}
- MCP server wrapper (`mcp/src/server.ts`).
- CLI hook execution and local daemon notice cache (`cli/src/integration/hook-run.ts`, `cli/src/daemon/notices.ts`).
{% /used-by %}

{% source path="cli/src/integration/hook-run.ts" role="owner" /%}
{% source path="cli/src/integration/hook-notices.ts" role="owner" /%}
{% source path="cli/src/daemon/notices.ts" role="owner" /%}
{% source path="mcp/src/live-guidance.ts" symbol="CHECK_INTERVAL_MS" role="owner" /%}
{% source path="mcp/src/notice-appender.ts" symbol="NOTICE_CHECK_INTERVAL_MS" role="owner" /%}
{% source path="mcp/src/build-info.ts" role="owner" /%}
{% source path="mcp/src/server.ts" role="caller" /%}
