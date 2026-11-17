# Live capture and harnesses

Live view projects what running agents are doing from runtime telemetry while enforcing strict privacy and authority boundaries. It never relies on UI heuristics to fabricate missing signals: when a harness cannot be observed or telemetry stops, the row reports that explicitly.

## What live view shows — and what never leaves the host

When telemetry is available, `AgentSession.runtimeSummary` surfaces:

- **Provenance and source**: `Managed` (started by the daemon), `Observed` (attached to a standalone local process), or `Unknown` (`t3` / self-reported), paired with `Source`: `Stream`, `Transcript`, `Hooks`, `Process`, `T3`, or `None`.
- **Current tool**: active tool name, optional `commandCategory`, and elapsed duration (`<name> for <age>`).
- **Files touched**: distinct count and up to 10 recent sanitized paths (`MAX_RECENT_FILES = 10`; tap parsers cap each event at 20 paths and 200 characters per path, normalized repo-relative where inside the repository).
- **Token totals**: aggregated `in`, `out`, and `cached` token counts across model calls or `model.completed` / `model.failed` events.
- **Waiting reason**: `Waiting for capacity` (`host-busy`), `Out of quota` (`quota`), `Waiting for approval` (`approval`), `Waiting for sub-agents` (`delegating`), or `Waiting for you` (`input` when native session state is `awaiting-input`).
- **Last activity**: relative age of the latest runtime or server activity; turns amber in fleet rows after 5 minutes (`QUIET_AFTER_SECONDS = 300`).
- **End class**: `Finished` (`ok`), `Out of quota` (`quota`), `Signed out` (`auth`), `Out of memory` (`oom`), `Stopped` (`killed`), or `Crashed` (`crash`).
- **Sub-agents and timeline**: nested child sessions in `AgentCrew`, todo plan steps in `AgentTrail`, and per-execution turns/tools/model calls in the Run-detail timeline (`GET .../runtime/executions/:executionId/timeline`).

### Tier 0 privacy filter

Tap parsers (`claude-stream`, `claude-transcript`, `codex-stream`, `codex-rollout`, `agy-stream`) and the runtime ingest scrubber (`scrubToTier0` in `sdk/src/runtime/content-policy.ts`) operate under Tier 0 content rules:

- **Discarded before leaving the host**: user prompts, assistant text/thinking deltas, raw shell commands, tool input arguments, tool outputs, file contents/diffs/patches, error message bodies (only coarse classification such as `quota`, `auth`, `oom`, `crash` is kept, with sanitized `endClass` evidence capped at 200 characters), and credentials/tokens.
- **Server-side scrubbing**: `scrubToTier0` drops keys matching secret/content patterns (`FORBIDDEN_KEY_PATTERN`), caps individual attributes at 8 KiB (`TIER0_MAX_ATTRIBUTE_BYTES`), and caps total attributes per event at 64 KiB (`TIER0_MAX_ATTRIBUTES_BYTES`).

### Authority boundary

Runtime telemetry carries **runtime-only provenance** (`runtimeOnlyProvenanceSchema` in `sdk/src/runtime/trust.ts`: `otlp`, `hook`, `native-log`, `log`, `plugin`, `process`, `t3`). In the daemon tap layer (`TapProvenance` in `sdk/src/runtime/tap.ts`: `stream`, `transcript`, `hook`, `process`), `toRuntimeIngest` maps `stream` and `transcript` to ingest `source: 'native-log'` while preserving `safeAttributes.provenance` for UI `Source` display. Runtime telemetry can mark a session active or show live progress, **but it never advances or completes semantic Run work** (`RunTask` status, `Brief` acceptance, `Report` submission, or `Run` completion). Semantic completion requires explicit `semanticCapableProvenance` actions (`manual`, `mcp`, `derived`, `import` — for example MCP tools `projects_session update`, `task_update`, the `execution.report` workflow, `projects_session end`).

## The three `liveCapture` levels

`liveCapture` (`TAP_LEVELS` in `sdk/src/runtime/tap.ts`) controls how much runtime tap telemetry leaves the host:

| Level | Session, turn, model/token, sub-agent, compaction, quota & approval events | `tool.started` / `tool.completed` / `tool.failed` events | `toolName`, `commandCategory`, `filePaths` attributes | When used as default |
| --- | --- | --- | --- | --- |
| `tool-metadata` | Emitted | Emitted | Included (sanitized) | Default on project `DevelopmentPolicy` (`DEFAULT_TAP_LEVEL`) and managed daemon launches |
| `lifecycle` | Emitted | Dropped | Stripped from all remaining events | Fallback in `attach.ts` when an observed process's project cannot be resolved or policy read fails; also forced automatically on volume cap |
| `off` | Dropped | Dropped | Stripped | Opt-out (installed harness hooks may still run independently) |

Filtering happens in `filterForLevel` inside `TapRunner` before events are queued to the outbox:

For managed launches configured for live capture, recovery reports omit captured
harness output at every level, including `off`. Crash notices use exit code or
signal evidence rather than raw log lines or provider error bodies. The run log
stays on the machine for local investigation.

- At **`off`**, `TapRunner` suppresses all runtime tap ingest (`acceptTap` and `session.ended` runtime events are skipped).
- At **`lifecycle`**, `isToolKind` events (`tool.started`, `tool.completed`, `tool.failed`) are dropped and `toolName` / `commandCategory` / `filePaths` are stripped from any non-tool event.
- At **`tool-metadata`**, full Tier 0 metadata (including tool names, coarse command categories, and repo-relative file paths) is forwarded.

### Configuring `liveCapture`

1. **Project policy (API / SDK)**:
   - REST: `PATCH /v1/organizations/:organizationId/delivery/projects/:projectId/development-policy` with `{ "liveCapture": "off" | "lifecycle" | "tool-metadata" }`
   - SDK (`@876/projects`): `client.delivery.policy.update(organizationId, projectId, { liveCapture: 'lifecycle' })`
   - Managed delegations cache the project's `liveCapture` policy for 60 seconds (`LIVE_CAPTURE_CACHE_TTL_SECONDS = 60`).
2. **Per-process environment override (`PROJECTS_LIVE_CAPTURE`)**:
   - Observed local processes and `eight76 run` can set `PROJECTS_LIVE_CAPTURE=off|lifecycle|tool-metadata` in the process environment.
   - `attach.ts` checks `PROJECTS_LIVE_CAPTURE` on the inspected process before consulting project policy; invalid values are ignored and fall back to policy resolution or `lifecycle`.

### Safeguards in `TapRunner`

`TapRunner` (`cli/src/daemon/taps/runner.ts`) polls output/transcript files every `1,000 ms`, flushes up to `200` events every `2,000 ms` (capped at `2,000` pending queued events), and enforces two automatic guards:

- **Volume cap (`5,000` events / 24h)**: if a tap emits 5,000 accepted events within `VOLUME_WINDOW_MS` (24 hours), `TapRunner` emits an `observer.warning` event (`stopReason: 'volume-cap'`) and downgrades `effectiveLevel` to `'lifecycle'` for the remainder of the session.
- **Unknown-format backoff (`3` consecutive lines)**: if 3 consecutive non-empty JSON lines fail to parse as recognized tap records (`UNKNOWN_STREAK_LIMIT = 3`), `TapRunner` emits `observer.warning` (`stopReason: 'unknown-format'`).

## What live view can see per harness

Live telemetry comes from up to four mechanisms depending on whether a session was launched by the daemon (`managed`) or detected on the machine (`observed`):

1. **Managed stream tap (`tap.mode: 'stream'`)**: the daemon launches the harness with structured JSON stdout flags and tails the run log (`TapRunner`, `provenance: 'stream'`).
2. **Observed transcript tailer (`attach.ts`)**: on Linux (where `/proc` exposes process env/cwd), `createTranscriptAttacher` discovers standalone `claude` and `codex` processes, skips daemon-managed PIDs, T3 descendants (`hasT3Ancestor`), and stream-tapped sessions (`tapped.by === 'stream'`), and tails their local JSONL logs from EOF (`provenance: 'transcript'`).
3. **Hooks / plugins (`eight76 setup` / `hook-config.ts`)**: installed harness hooks call `eight76 hook <harness> <event>`. When a session already has `tapped` set, `hook-run.ts` skips duplicate bookkeeping so hooks do not overwrite stream/transcript telemetry (retaining only notice delivery and top-level `Stop` notices).
4. **OTLP & native capability profiles (`apps/api/src/modules/runtime/`)**: server-side OTLP ingestion (`POST .../runtime/otlp`) and `observerHealth` checks gate expected signals against pinned harness versions.

### Harness matrix

| Harness (`key`) | Managed launch mode | Observed process transcript tailing | Hook / plugin integration | `liveCapabilities` (seed profile) | What live view sees |
| --- | --- | --- | --- | --- | --- |
| **Claude Code** (`claude` / `claude-code`) | `stream` (`--output-format stream-json --verbose`, `--session-id`) | `~/.claude/projects/.../<id>.jsonl` (or `$CLAUDE_CONFIG_DIR/projects/`) + `subagents/agent-*.jsonl` (polled every `1s`) | 10 nested hooks in `.claude/settings.json` | `activity: supported`, `dynamicTitle: supported`, `todos: supported`, `subAgents: supported` | Turns, per-turn model & tokens (`in`/`out`/`cached`), tools + categories + repo-relative paths, sub-agent launches/completions, todos, compaction boundaries, rate-limit `quota.exhausted`. OTLP mapper supports `claude-code` `2.1.x`. |
| **Codex CLI** (`codex` / `codex-cli`) | `stream` (`exec --json`) | `$CODEX_HOME/sessions/**/rollout-*.jsonl` (or `~/.codex/sessions/`) | `hooks: null` in seed profile (uses stream/rollout taps; `hook-config.ts` supports Codex `PostToolUse` todo matcher when configured) | `activity: partial`, `dynamicTitle: none`, `todos: partial`, `subAgents: partial` | Turns (`turn.*`/`task_*`), model & reasoning effort (`turn_context`), token usage (`token_count`/`turn.completed`), `shell` (`command_execution`), `apply_patch` (`file_change` + `filePaths`), `<server>.<tool>` (`mcp_tool_call`), sub-agents (`collab_tool_call`), compaction, `usage limit` errors (`quota.exhausted`). OTLP mapper supports `codex-cli` `0.162.x`. |
| **Antigravity** (`agy`) | `stream` (`--output-format stream-json`) | None in `attach.ts` | `.gemini/config/hooks.json` (`SessionStart`, `PreInvocation`, `Stop`) | `unverified` across all 4 fields in seed profile | Managed stream parses `init`, `step_update` (`user_input`, `agent_response`, `tool` with `toolName`/`commandCategory`/`filePaths`), `result` (model, tokens, duration, cost), and `AGY_ERROR: ... RESOURCE_EXHAUSTED` with reset timestamp. |
| **OpenCode** (`opencode`) | `hooks` (`flags: []`) | None in `attach.ts` | JS plugin `.config/opencode/plugins/eight76.js` | `activity: supported`, `dynamicTitle: none`, `todos: supported`, `subAgents: partial` | Activity, todos, and partial sub-agent tracking via the OpenCode plugin (`opencode-native.ts` also maps `opencode.db` `2.0.x` rows; OpenCode's native OTLP logs are ignored because they carry only watcher/config noise). |
| **Cursor** (`cursor`) | `process` (`flags: []`) | None in `attach.ts` | `.cursor/hooks.json` (`sessionStart`, `preCompact`, `postToolUse`, `subagentStart`, `subagentStop`, `sessionEnd`) | `activity: none`, `dynamicTitle: none`, `todos: unverified`, `subAgents: partial` | Session start/end, compaction, sub-agent lifecycle, todo sync via hooks, and process liveness. No stream/transcript tool-level tap. |
| **Gemini CLI** (`gemini`) | N/A (`setup.ts` target) | None in `attach.ts` | `.gemini/settings.json` (`SessionStart`, `BeforeAgent`, `AfterTool`, `SessionEnd`) | N/A | Hook lifecycle, tool notice polling, and MCP session reporting. |
| **T3 threads** (`t3` / `t3-code`) | External runtime (`cli/src/daemon/runtimes/t3.ts`) | Skipped by `attach.ts` (`hasT3Ancestor`) | Emits runtime events directly from `t3_thread_read` / `t3_thread_wait` | External runtime authority (`Source: T3`) | Turn open/close, idle state, T3 item/tool names, pending `user_input_request` questions, and `session.ended` reason (`provenance: 't3'`). |
| **Cline** (`cline`), **Muse** (`muse`), **Command Code** (`command-code`), and other CLI harnesses (`copilot`, `amp`, `goose`, `aider`, `qwen`, `kimi`, `kiro`, `droid`, `grok`, `q`, `kilo`, `warp`, `openhands`) | `process` (`flags: []`) | None in `attach.ts` | `hooks: null` | `cline`: `activity: unverified`, `dynamicTitle: none`, `todos: none`, `subAgents: none`; others: all `unverified` | Process existence/heartbeat and exit classification (`Source: Process`), or `Not observable` when unsupported (`source: 'none'` or `observerHealth: 'unsupported'`). SDK ships native-store mappers for `muse-code` `1.4.x` (`muse-native.ts`) and `cline` `3.0.x` (`cline-native.ts`) and fallback `generic-process.ts`. |

### Observer health and `"Not observable"`

Registered observers maintain an `observerHealth` state (`sdk/src/runtime/display-state.ts`, `apps/api/src/modules/runtime/runtime.observer.service.ts`):

- **`starting`**: observer registered with expected capabilities, waiting for first recognized events.
- **`healthy`**: expected events are arriving within the heartbeat freshness window (`300s` default).
- **`blind`** / **`degraded`** / **`lost`**: shown in the UI as **Telemetry blind**, **Telemetry degraded**, or **Telemetry lost** (for example when MCP/process activity continues without expected telemetry, malformed counts spike, or heartbeats stop).
- **`stopped`**: observer cleanly stopped and credential revoked.
- **`unsupported`** (or `source === 'none'`): the fleet row displays a single **`Not observable`** badge (with `endClass` if ended) and suppresses `Last activity`, tool, file count, and token claims so users are never shown misleading idle guesses.

### Host platform note (Linux vs macOS)

- **Linux (`/proc`)**: `observer.ts` (`readProcfs`) reads process command line, `cwd`, `HOME`, `CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `PROJECTS_EXECUTION_ID`, `PROJECTS_LIVE_CAPTURE`, and `T3_THREAD_ID` / `T3CODE_THREAD_ID`, allowing `attach.ts` to attribute standalone processes to projects and tail their transcript/rollout files.
- **macOS (`ps`)**: `readPs` cannot inspect process environment variables or working directories of arbitrary processes, so `attach.ts` skips unobserved transcript attachment when env/cwd attribution is unavailable. Managed daemon launches (`provenance: 'stream'`) and installed hooks (`eight76 setup`) still work normally on macOS.
