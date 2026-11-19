---
title: Agent delegation architecture
summary: Durable ledger topology, context-based lineage attachment, managed and observed delegation paths, recovery reports, capabilities, and T3 Code adapter.
layer: internals
kind: architecture
sources:
  - cli/src/daemon/engine.ts
  - cli/src/daemon/delegations.ts
  - cli/src/daemon/session-artifacts.ts
  - cli/src/daemon/command-channel.ts
  - cli/src/daemon/resume.ts
  - cli/src/daemon/runtimes/t3.ts
  - mcp/src/delegate-tools.ts
  - apps/api/src/modules/delivery/delivery.routes.ts
replaces:
  - /root/projects/876-projects/docs/architecture/agent-delegation.md
---

# Agent delegation architecture

876 Projects acts as the durable **ledger** of agent work rather than a mandatory process launcher. It tracks work across arbitrary harnesses (Claude Code, Codex, OpenCode, Cursor, Gemini CLI, Antigravity, T3 Code) using seven foundational principles: never gate or kill unowned processes, fail open when tracking services are unreachable, enforce one writer per fact, push notices instead of polling, keep record creation cheap, never invoke paid LLMs during preflight, and execute prebuilt agent-tool bundles only (`pnpm agent-tools:build`).

## Component boundaries

| Component | Owns | Never does |
| --- | --- | --- |
| Projects API (ledger) | Durable records, lineage, attempts, derived session state, notices, route health, lost-process reconciliation, edition capabilities | Launch local processes |
| Agent daemon (`eight76 daemon`) | Managed process groups, registered PID observation, exit classification, recovery reports, scope diffs, memory admission, route health, local wait/events, retry outbox | Block launches, kill unowned processes, compile code, call LLMs |
| Harness hooks | Session presence/activity, env propagation, PID registration, launch intent, notice injection | Deny tool calls, compile code, block past 1.5 s budget |
| MCP server | Six-tool surface, identity resolution, `projects_context` Brief join, `delegate.*` workflows, notice appending | Spawn worker processes directly |
| External runtimes (such as T3 Code) | External thread and process execution | Subsumed by 876 (observed via Brief claim and optional T3 adapter) |

## Five-step identity and lineage resolution

Child executions attach to their parent and assignment on first match without blocking:

1. **Managed launch:** `PROJECTS_EXECUTION_ID` and `PROJECTS_DELEGATION_TOKEN` injected by the daemon (bound before start).
2. **Inherited parent context:** `PROJECTS_PARENT_SESSION` (`agex_...` or `<harness>:<nativeSessionId>`) plus optional `PROJECTS_BRIEF_ID`. Claude Code `SessionStart` appends `export PROJECTS_PARENT_SESSION=claude-code:<session_id>` to `$CLAUDE_ENV_FILE`. Self-references are ignored.
3. **Process ancestry:** Walks up to 20 parent PIDs (`/proc/<pid>/stat` on Linux; `ps -o ppid=,lstart= -p` on macOS) against `~/.876/pids/<pid>.json`, verifying OS start times to defeat PID reuse.
4. **Brief claim:** First `projects_context({ brief })` call registers an attempt on the Brief under the Brief's parent Execution (works across hosts, T3 Code threads, Cursor, and cloud runners).
5. **Root fallback:** Starts or attaches as a standalone root session (or stays untracked if unconfigured).

`Execution.nativeRef` stores `<harnessKey>:<nativeSessionId>[#<agentId>]` (`claude-code`, `codex`, `cursor`, `opencode`, `agy`, `gemini`). Lineage (`parentExecutionId`) is orthogonal to `runId` (D09): a child may execute on a sub-Issue's Run while preserving its parent link.

## Three orthogonal Execution statuses

| Dimension | Storage | Writer | Values |
| --- | --- | --- | --- |
| Process status | `ExecutionRuntimeBinding.runtimeStatus` (`pid`, `exitCode`, `terminationReason`, `heartbeatAt`) | Process owner (`projects`, `observed`, `external`, or `SessionEnd` fallback) | `pending`, `starting`, `connected`, `running`, `exited`, `lost`, `startup_failed`, `cancelled` |
| Work result | `Execution.reportResult` and `ExecutionReport` (`standard \| recovery`) | Worker (`execution.report`), else daemon/hook/server synthetic recovery report | `none`, `partial`, `final` |
| Review status | `ExecutionReview` / `Execution.accepted*` | Orchestrator or human reviewer | Not reviewed, accepted, changes requested, blocked, inconclusive |

Key timing rules (`cli/src/daemon/engine.ts`):

- Only the child's own MCP initialize/attach or first hook sets `connected`. After `startupWindowMs` (`240_000` ms / 240 s), an unconnected worker continues running with notice "running without an 876 connection" and is never killed; exiting before connecting records `startup_failed`.
- Daemon heartbeats fire every `60_000` ms (60 s). Bindings silent > 600 s become `lost`; terminal bindings older than 120 s finalize via server reconciliation.
- On exit, the daemon waits `reportWaitMs` (`30_000` ms / 30 s) for a worker final report before generating a synthetic `recovery` report containing classified exit cause, redacted output tail, git status diff vs launch baseline, and `scopePaths`/`forbiddenPaths` audit (`scope.violation` notice emitted; files are never auto-reverted).

## Managed vs observed delegation and retries

- **Managed path (`delegate.start`, `eight76 delegate`):** Creates/reuses Brief, runs zero-LLM preflight and memory admission, selects a healthy route, spawns the worker in its own process group with injected delegation env vars, and supports `mode: 'async'` or `'wait'`, `projects_read resource delegation`, `delegate.wait`, and `delegate.cancel` (CLI: `eight76 delegate`, `wait`, `children`, `cancel`).
- **Observed path:** Native commands (`claude`, `codex exec`, native subagents) attach via env, PID ancestry, or Brief claim; daemon watches registered PIDs when running, or hooks/server reconciliation handle drops.
- **Sequential re-attempts:** Retries reuse the same Brief via `continuationOfExecutionId` and `continuationNote` with monotonic attempt indices `1..N` rather than creating duplicate Briefs.

## Capabilities, local resume, and T3 Code adapter

A single CLI/MCP binary adapts to `GET /delivery/runtime-capabilities` (cached 10 minutes in `cli/src/daemon/session-artifacts.ts`):

- **`transcriptUpload`:** Daemon records `resume` and `transcriptPath` (path only, never bytes) on terminal runtime metadata; invokes `876-projects-capture` to redact and upload only when `transcriptUpload`, org `transcriptCapture`, and project policy (`redacted` or `raw-restricted`) all hold. Community never uploads content.
- **Local resume (`cli/src/daemon/resume.ts`):** Records `{ harness, nativeSessionId, cwd, command }` for `claude --resume <id>`, `codex resume <id>`, and `cursor-agent --resume <id>` (other harnesses record `resumeUnavailable`). `eight76 resume <executionId> [--print]` validates `cwd` and launches with `PROJECTS_PARENT_SESSION`.
- **`remoteContinue` (`cli/src/daemon/command-channel.ts`):** Polls `GET /delivery/daemon/commands?hostId=<host>` for `{ id, kind: 'resume', executionId }`, starts detached resume commands, and acknowledges successful launches via `POST /delivery/daemon/commands/:id/ack`.
- **T3 Code runtime adapter (`cli/src/daemon/runtimes/t3.ts`):** Profiles configured with `{ runtime: "t3", environmentUrl, providerInstanceId?, model?, workspaceStrategy? }` launch T3 threads with `876 brief: <briefId>`, bind `authority: 'external'`, `provider: 't3'` (`threadRef`/`runRef`), long-poll `t3_thread_wait` (max 10 min per call) with heartbeats, map `completed → completed`, `failed/rolled_back → crashed`, `interrupted/cancelled → canceled`, and route `delegate.cancel` to `t3_thread_interrupt`. Pair once with `eight76 t3 connect --url <url> --pairing-code <code>`; tokens expire after 30 days with no refresh (`projects/t3-not-connected`). Observation state lives in daemon memory, so daemon restarts fall back to server heartbeat-staleness reconciliation.

{% used-by targets=["how-to:PROJ/agent-sessions-and-mcp", "workflow:PROJ/delivery-lifecycle"] %}
- Daemon delegation engine (`cli/src/daemon/engine.ts`, `delegations.ts`).
- MCP `delegate.*` workflows (`mcp/src/delegate-tools.ts`).
{% /used-by %}

{% source path="cli/src/daemon/engine.ts" role="owner" /%}
{% source path="cli/src/daemon/delegations.ts" role="owner" /%}
{% source path="cli/src/daemon/session-artifacts.ts" role="owner" /%}
{% source path="cli/src/daemon/command-channel.ts" role="owner" /%}
{% source path="cli/src/daemon/resume.ts" role="owner" /%}
{% source path="cli/src/daemon/runtimes/t3.ts" role="owner" /%}
{% source path="mcp/src/delegate-tools.ts" role="caller" /%}
{% decision id="D01" plan="agent-delegation" status="accepted" summary="876 Projects is the durable ledger of agent work, not a mandatory launcher" /%}
{% decision id="D05" plan="agent-delegation" status="accepted" summary="Decouple process status, work result report, and review status" /%}
{% decision id="D08" plan="agent-delegation" status="accepted" summary="Retries attach sequential attempts to the same Brief" /%}
{% decision id="D14" plan="agent-delegation" status="accepted" summary="Single CLI/MCP binary adapts to advertised edition capabilities" /%}
