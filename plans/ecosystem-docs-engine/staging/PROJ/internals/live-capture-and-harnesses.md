---
title: Live agent capture, Tier 0 privacy, and harness matrix
summary: Runtime telemetry projection, Tier 0 privacy scrubbing, runtime-only provenance boundaries, liveCapture tap levels, TapRunner safeguards, and per-harness coverage.
layer: internals
kind: architecture
sources:
  - sdk/src/runtime/content-policy.ts
  - sdk/src/runtime/trust.ts
  - sdk/src/runtime/tap.ts
  - sdk/src/runtime/display-state.ts
  - cli/src/daemon/taps/runner.ts
  - cli/src/daemon/taps/attach.ts
  - cli/src/harnesses/adapters.ts
  - apps/api/src/modules/runtime/runtime.observer.service.ts
replaces:
  - /root/projects/876-projects/docs/projects/fleet/live-capture-and-harnesses.md
---

# Live agent capture, Tier 0 privacy, and harness matrix

Live agent telemetry projects what running sessions are doing into `/agents`, `/fleet`, and Run timelines (`GET .../runtime/executions/:executionId/timeline`) without fabricating missing signals. When a harness is unobservable or telemetry stops, the UI surfaces that state explicitly.

## Runtime summary projection (`AgentSession.runtimeSummary`)

When telemetry is present, sessions expose:

- **Provenance and source:** `Managed` (daemon-started), `Observed` (standalone process), or `Unknown` (`t3` / self-reported), paired with `Source`: `Stream`, `Transcript`, `Hooks`, `Process`, `T3`, or `None`.
- **Active tool & files touched:** Current tool name, coarse `commandCategory`, elapsed age, distinct file count, and up to `MAX_RECENT_FILES = 10` sanitized repo-relative paths (each event capped at 20 paths and 200 chars/path).
- **Token totals, waiting reasons, activity & end class:** Aggregated `in`/`out`/`cached` tokens; waiting states (`host-busy`, `quota`, `approval`, `delegating`, `input`); relative last-activity age (amber after `QUIET_AFTER_SECONDS = 300`); end classes (`ok`, `quota`, `auth`, `oom`, `killed`, `crash`); nested children (`AgentCrew`) and RunTask trails (`AgentTrail`).

## Tier 0 privacy filter and authority boundary

- **Host-side & server-side scrubbing (`sdk/src/runtime/content-policy.ts`):** Tap parsers (`claude-stream`, `claude-transcript`, `codex-stream`, `codex-rollout`, `agy-stream`) discard user prompts, assistant text/thinking deltas, raw shell commands, tool inputs/outputs, file contents/diffs, error bodies (retaining coarse `endClass` evidence `<= 200` chars), and credentials before leaving the host. `scrubToTier0` drops `FORBIDDEN_KEY_PATTERN` keys and enforces `TIER0_MAX_ATTRIBUTE_BYTES` (`8` KiB) per attribute and `TIER0_MAX_ATTRIBUTES_BYTES` (`64` KiB) per event.
- **Runtime-only provenance (`sdk/src/runtime/trust.ts`):** Telemetry provenance (`otlp`, `hook`, `native-log`, `log`, `plugin`, `process`, `t3`; tap `stream`/`transcript` map to `native-log` while retaining `safeAttributes.provenance`) **never** advances or completes semantic Run state (`RunTask`, `Brief` acceptance, `Report`, or `Run` completion). Semantic mutations require `semanticCapableProvenance` (`manual`, `mcp`, `derived`, `import` via `projects_session`, `projects_write`, `execution.report`).

## The three `liveCapture` levels and `TapRunner` safeguards

Configured via `PATCH /v1/organizations/:organizationId/delivery/projects/:projectId/development-policy` (`{ liveCapture }`, cached `60` s for managed launches) or per-process env `PROJECTS_LIVE_CAPTURE=off|lifecycle|tool-metadata` (checked first by `attach.ts`):

| Level (`TAP_LEVELS`) | Session, turn, model/token, sub-agent, compaction, quota & approval events | `tool.*` events | `toolName`, `commandCategory`, `filePaths` | Default usage |
| --- | --- | --- | --- | --- |
| `tool-metadata` | Emitted | Emitted | Included (sanitized) | Default `DevelopmentPolicy` and managed launches |
| `lifecycle` | Emitted | Dropped | Stripped from all events | Fallback in `attach.ts` on unresolved project/policy; automatic volume-cap downgrade |
| `off` | Dropped | Dropped | Stripped | Opt-out (installed hooks still run independently) |

For managed launches configured for live capture, recovery reports omit captured harness output at every level (including `off`), reporting exit codes/signals instead while keeping the run log local.

`TapRunner` (`cli/src/daemon/taps/runner.ts`) polls every `1,000` ms, flushes up to `200` events every `2,000` ms (queue cap `2,000`), and enforces:

- **Volume cap (`VOLUME_CAP_EVENTS = 5_000` per 24 h):** Emits `observer.warning` (`stopReason: 'volume-cap'`) and downgrades `effectiveLevel` to `'lifecycle'` for the rest of the session.
- **Unknown-format backoff (`UNKNOWN_STREAK_LIMIT = 3`):** After 3 consecutive unrecognized non-empty JSON lines, emits `observer.warning` (`stopReason: 'unknown-format'`).

## Four telemetry mechanisms and harness coverage

1. **Managed stream tap (`provenance: 'stream'`):** Structured JSON stdout flags tailed by `TapRunner`.
2. **Observed transcript tailer (`cli/src/daemon/taps/attach.ts`, Linux `/proc`):** Tails standalone `claude` and `codex` JSONL logs from EOF (`provenance: 'transcript'`), skipping daemon-managed PIDs, T3 descendants (`hasT3Ancestor`), and already stream-tapped sessions. *(macOS `ps` cannot inspect arbitrary process env/cwd, so unobserved transcript tailing is skipped on macOS while managed stream taps and hooks work normally.)*
3. **Hooks/plugins (`eight76 setup`):** Skips duplicate bookkeeping when `tapped` is already set, preserving notice delivery.
4. **OTLP & native capability profiles (`apps/api/src/modules/runtime/`):** Server-side `POST .../runtime/otlp` and pinned harness version profiles.

| Harness | Managed tap | Observed transcript tail | Hook / plugin | Coverage notes |
| --- | --- | --- | --- | --- |
| Claude Code (`claude` / `claude-code`) | `stream` (`--output-format stream-json --verbose`, `--session-id`) | `~/.claude/projects/.../<id>.jsonl` + `subagents/agent-*.jsonl` | 10 hooks in `.claude/settings.json` | Turns, tokens, tools/paths, sub-agents, todos, compaction, `quota.exhausted`; OTLP `2.1.x` |
| Codex CLI (`codex` / `codex-cli`) | `stream` (`exec --json`) | `$CODEX_HOME/sessions/**/rollout-*.jsonl` | Optional `PostToolUse` todo matcher | Turns, model/effort, tokens, `shell`, `apply_patch`, MCP calls, sub-agents, compaction, quota; OTLP `0.162.x` |
| Antigravity (`agy`) | `stream` (`--output-format stream-json`) | None | `.gemini/config/hooks.json` | Managed stream parses `init`, `step_update`, `result`, and `RESOURCE_EXHAUSTED` with reset time |
| OpenCode (`opencode`) | `hooks` | None | `.config/opencode/plugins/eight76.js` | Activity, todos, partial sub-agents; `opencode-native.ts` maps `opencode.db` `2.0.x` (native OTLP ignored as noisy) |
| Cursor (`cursor`) | `process` | None | `.cursor/hooks.json` | Session lifecycle, compaction, sub-agents, todos via hooks; no tool-level stream tap |
| Gemini CLI (`gemini`) | N/A | None | `.gemini/settings.json` | Hook lifecycle, tool notice polling, MCP reporting |
| T3 Code (`t3`) | External runtime (`runtimes/t3.ts`) | Skipped (`hasT3Ancestor`) | Direct `t3_thread_read`/`wait` | Turns, idle state, T3 tools, `user_input_request`, `session.ended` (`Source: T3`) |
| Cline, Muse, and other CLIs | `process` | None | None | Process liveness & exit class (`Source: Process`) or `Not observable`; SDK ships native mappers for `muse-code` `1.4.x` and `cline` `3.0.x` |

## Observer health and `"Not observable"`

`observerHealth` (`sdk/src/runtime/display-state.ts`, `runtime.observer.service.ts`) transitions across `starting`, `healthy` (within 300 s heartbeat window), `blind` / `degraded` / `lost` (rendered as **Telemetry blind / degraded / lost**), `stopped`, and `unsupported`. When `unsupported` or `source === 'none'`, the fleet row displays a single **`Not observable`** badge and suppresses misleading idle/tool/token claims.

{% used-by targets=["runbook:PROJ/machines-and-fleet-runbook", "architecture:PROJ/runtime-history-and-retention"] %}
- Agent session runtime projections (`/agents`, `/fleet`, Run timeline).
- Daemon `TapRunner` and transcript attacher (`cli/src/daemon/taps/`).
{% /used-by %}

{% source path="sdk/src/runtime/content-policy.ts" symbol="scrubToTier0" role="enforcer" /%}
{% source path="sdk/src/runtime/trust.ts" symbol="runtimeOnlyProvenanceSchema" role="enforcer" /%}
{% source path="sdk/src/runtime/tap.ts" symbol="TAP_LEVELS" role="owner" /%}
{% source path="sdk/src/runtime/display-state.ts" role="owner" /%}
{% source path="cli/src/daemon/taps/runner.ts" symbol="VOLUME_CAP_EVENTS" role="enforcer" /%}
{% source path="cli/src/daemon/taps/attach.ts" role="owner" /%}
{% source path="apps/api/src/modules/runtime/runtime.observer.service.ts" role="owner" /%}
