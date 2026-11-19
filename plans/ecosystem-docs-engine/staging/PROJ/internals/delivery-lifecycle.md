---
title: How delivery and execution runtime lifecycle works
summary: State transitions, heartbeat liveness, server recovery reports, continuation attempts, and work-authorization gates for Delivery Runs and Executions.
layer: internals
kind: workflow
sources:
  - apps/api/src/modules/delivery/delivery.runtime-service.ts
  - apps/api/src/modules/delivery/delivery.recovery-service.ts
  - apps/api/src/modules/delivery/delivery.lifecycle.ts
  - apps/api/src/modules/agent-sessions/agent-session.repository.ts
  - sdk/src/types/agent-sessions.ts
replaces:
  - /root/projects/876-projects/docs/architecture/projects-delivery-lifecycle.md
---

# How delivery and execution runtime lifecycle works

Agent sessions are modeled as **Executions** participating in **Runs**. Root sessions create a new Issue unless the user explicitly names an existing Issue. Lineage (`parentExecutionId`) is independent of Run membership (`runId`): a child defaults to its Brief's Run or its parent's Run, or may execute on a sub-Issue's Run in the same tenant while preserving its parent link. A single Brief supports multiple sequential Execution attempts (`POST /delivery/briefs/:briefId/attempts`), chained by `continuationOfExecutionId` without minting duplicate Briefs. RunTasks record semantic plan progress.

## State diagram and transitions

Process lifecycle is tracked on `ExecutionRuntimeBinding` (`authority: 'projects' | 'external' | 'observed'`) via `runtimeStatus`:

{% state-machine entity="ExecutionRuntimeBinding" initial="pending" title="Execution runtime status lifecycle" %}
{% state id="pending" label="Pending" %}Binding created; launcher has not yet started the process.{% /state %}
{% state id="starting" label="Starting" %}Launcher is spawning the harness process.{% /state %}
{% state id="connected" label="Connected" %}Harness process attached and reporting heartbeats.{% /state %}
{% state id="running" label="Running" %}Harness process actively executing work.{% /state %}
{% state id="startup_failed" label="Startup failed" terminal=true %}Process failed to initialize; finalizes execution as failed.{% /state %}
{% state id="exited" label="Exited" terminal=true %}Process exited normally or with an exit code.{% /state %}
{% state id="cancelled" label="Cancelled" terminal=true %}Process stopped or cancelled intentionally.{% /state %}
{% state id="lost" label="Lost" terminal=true %}No heartbeat received within the 600-second server cutoff.{% /state %}
{% transition from="pending" to="starting" event="launch_start" /%}
{% transition from="pending" to="connected" event="runtime_connect" /%}
{% transition from="pending" to="running" event="runtime_run" /%}
{% transition from="pending" to="startup_failed" event="launch_fail" /%}
{% transition from="pending" to="exited" event="process_exit" /%}
{% transition from="pending" to="cancelled" event="cancel" /%}
{% transition from="pending" to="lost" event="heartbeat_timeout" /%}
{% transition from="starting" to="connected" event="runtime_connect" /%}
{% transition from="starting" to="running" event="runtime_run" /%}
{% transition from="starting" to="startup_failed" event="launch_fail" /%}
{% transition from="starting" to="exited" event="process_exit" /%}
{% transition from="starting" to="cancelled" event="cancel" /%}
{% transition from="starting" to="lost" event="heartbeat_timeout" /%}
{% transition from="connected" to="running" event="runtime_run" /%}
{% transition from="connected" to="startup_failed" event="launch_fail" /%}
{% transition from="connected" to="exited" event="process_exit" /%}
{% transition from="connected" to="cancelled" event="cancel" /%}
{% transition from="connected" to="lost" event="heartbeat_timeout" /%}
{% transition from="running" to="startup_failed" event="launch_fail" /%}
{% transition from="running" to="exited" event="process_exit" /%}
{% transition from="running" to="cancelled" event="cancel" /%}
{% transition from="running" to="lost" event="heartbeat_timeout" /%}
{% transition from="exited" to="running" event="resume" allowed=false %}Terminal bindings never reopen; start a new continuation Execution instead.{% /transition %}
{% transition from="lost" to="connected" event="late_heartbeat" allowed=false %}Lost bindings are terminal and cannot return to active states.{% /transition %}
{% /state-machine %}

## Statuses and session liveness

`agentSessionState` (`sdk/src/types/agent-sessions.ts`) derives four states from `endedAt`, `process.status`, `process.heartbeatAt`, and `lastActivityAt` (`AGENT_SESSION_ACTIVE_MS = 120_000`, `AGENT_SESSION_IDLE_MS = 900_000`, `AGENT_PROCESS_STALE_MS = 180_000`, `AGENT_PROCESS_LOST_MS = 600_000`):

| Derived `AgentSessionState` | Bound execution rule (`starting`, `connected`, `running`) | Unbound fallback |
| --- | --- | --- |
| `active` | Fresh heartbeat (`< 180` s) and `lastActivityAt` within `120` s | `lastActivityAt` within `120` s |
| `idle` | Fresh heartbeat (`< 180` s) and `lastActivityAt` at least `120` s old | `lastActivityAt` between `120` s and `900` s (`15` min) |
| `stalled` | Live binding with `heartbeatAt` at least `180` s old (overrides recent tool activity) | `lastActivityAt` at least `900` s (`15` min) old |
| `ended` | `endedAt` / `sessionOutcome` set, or `runtimeStatus` in `startup_failed`, `exited`, `cancelled`, `lost` | Execution marked terminal |

Launchers and daemons bind runtime metadata (`pid`, `hostId`) and send periodic heartbeats and exit transitions; workers may self-report `connected`/`running` and heartbeats via `runtime-update`. Runtime telemetry never decides `agentSessionState` or satisfies verification checks.

## Side effects and failure recovery

{% side-effects title="Server reconciliation side effects" async=true %}
- **Lost cutoff (600 s):** Server reconciliation marks any non-terminal binding with no heartbeat for 600 seconds as `lost`.
- **Execution finalization (120 s):** Finalizes executions whose binding has remained terminal for 120 seconds (`startup_failed` resolves as `failed`; other unexpected terminations resolve as `interrupted`).
- **Idempotent recovery report:** Writes one `recovery` report keyed by `sourceRef = server:recovery:<executionId>` whenever a worker ends without submitting a final report.
{% /side-effects %}

| Failure | Recovery behavior |
| --- | --- |
| Worker process crashes without calling `execution.report` | After binding becomes terminal (or hits the 600 s lost cutoff) plus 120 s grace, reconciliation finalizes the Execution and writes `server:recovery:<executionId>`. |
| Orchestrator without process observer has a child fail `startup_failed` | Child fails cleanly without marking the parent orchestrator dead. |
| Stale non-terminal Run past 24 hours (`86400` s) without live executions or active wait window | Flagged by `getLifecycleDiagnostics` (`nonterminalRunBeyondInterruptionTtl`) for recovery/interruption. |

## Work-authorization gates

Planning and tracking mutations (Runs, Briefs, RunSteps, RunTasks, Executions) do not require an `implement` work-authorization grant. Verification writes (`projects_write resource verification action create|update`, `verify` steps) and merges (`github_merge`, `integrate` steps) remain explicitly work-authorization gated.

{% used-by targets=["concept:PROJ/projects-domain-model", "architecture:PROJ/agent-delegation-architecture"] %}
- Agent daemon heartbeats and exit reporting (`cli/src/daemon/`).
- Delivery recovery cron and lifecycle diagnostics (`apps/api/src/modules/delivery/delivery.recovery-service.ts`).
{% /used-by %}

{% source path="apps/api/src/modules/delivery/delivery.runtime-service.ts" role="enforcer" /%}
{% source path="apps/api/src/modules/delivery/delivery.recovery-service.ts" symbol="getLifecycleDiagnostics" role="owner" /%}
{% source path="apps/api/src/modules/agent-sessions/agent-session.repository.ts" role="enforcer" /%}
{% source path="sdk/src/types/agent-sessions.ts" symbol="agentSessionState" role="enforcer" /%}
{% decision id="D09" status="accepted" summary="Execution lineage (parentExecutionId) is independent of Run membership" /%}
