# Agent delegation architecture

Durable architecture and reference specification for agent delegation, lineage,
process monitoring, routing, notifications, and execution reporting in 876
Projects.

## 1. Objective and principles

876 Projects is the durable **ledger** of agent work, not a mandatory launcher.
It organizes and tracks work across arbitrary agent runtimes (Claude Code, Codex,
opencode, Cursor, Gemini CLI, Antigravity, T3 Code) through rich records: Goals,
Issues, Plans, Decisions, Runs, Briefs, Executions, Reports, and Notices.

Core principles:

1. **Never gate, never kill what you did not start.** No 876 component blocks a
   launch or terminates a process it does not own. (The daemon kills only
   processes it launched, and only when `cancel` is requested or `maxRuntimeMs`
   is exceeded.)
2. **Fail open.** If the API, daemon, or MCP server is unreachable, workers still
   run; tracking records and state reconcile when connectivity returns.
3. **One writer per fact.** The process owner writes process status; the worker
   writes its report; the orchestrator reviews results; the server derives
   notices from durable state transitions.
4. **Push, don't poll.** Orchestrators receive notices in their next MCP tool
   result or turn, or block asynchronously on `eight76 wait` / the `delegate.wait` workflow.
5. **Rich records, cheap operations.** Every delegation is a Brief and an
   Execution; Goals, Issues, Plans, and Decisions are encouraged; no record is a
   prerequisite for launching work.
6. **No paid probes.** Preflight checks and health inspections never invoke an LLM.
7. **No compiling at runtime.** Hooks, MCP, and the daemon execute prebuilt
   bundles only (`pnpm agent-tools:build`).

## 2. System topology

```
                         876 Projects API  (ledger, Community; Cloud adds capabilities)
   Goals · Issues · Plans · Runs · Briefs · Executions · Reports · RuntimeBindings · Notices · RouteHealth
        ▲                ▲                         ▲                               ▲
        │ MCP tools      │ hook events             │ runtime-update, reports,      │ capabilities
        │                │ (sessions, activity)    │ route health (outbox, retry)  │ (transcripts, resume…)
 ┌──────┴──────┐   ┌─────┴──────┐          ┌───────┴──────────────────────────┐ │
 │ 876 MCP     │   │ eight76    │  socket  │ agent daemon  (eight76 daemon)   │─┘
 │ (per agent) │◄─►│ hooks      │◄────────►│ · managed launches (process grp) │
 │ delegate,   │   │ SessionStart writes   │ · pid watcher (any agent)        │
 │ projects_context│  │ PROJECTS_PARENT_SESSION│ · exit classification            │
 │ notices     │   │ to CLAUDE_ENV_FILE;   │ · recovery reports + scope diff  │
 └─────────────┘   │ registers pid         │ · route health / quota           │
        ▲          └───────────────┘       │ · admission (memory)             │
        │                                  │ · journal + outbox               │
        │ attach (env → pid ancestry → brief claim)    · wait/events (local)  │
 ┌──────┴───────────────────────────────┐  └──────────┬───────────────────────┘
 │ any agent: claude, codex, agy,       │             │ spawns (managed) / watches (observed)
 │ opencode, cursor, gemini, T3 threads │◄────────────┘
 └──────────────────────────────────────┘
          external runtimes (T3 Code): own their processes; 876 observes via brief claim
          and, optionally, a daemon runtime adapter that mirrors T3 thread state
```

### Component boundaries

| Component             | Owns                                                                                                                                                                       | Never does                                                                  |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| **API (ledger)**      | Durable records, lineage, attempts, derived session state, notices, route health, reconciliation of lost processes, edition capabilities                                   | Launch processes                                                            |
| **Agent daemon**      | Processes it launched, watching registered PIDs, exit classification, recovery reports, scope diffs, memory admission, route-health observation, local wait/events, outbox | Block or deny launches; kill unowned processes; compile code; invoke models |
| **Hooks**             | Session presence and activity, environment variable propagation, PID registration, launch-intent recording, notice injection                                               | Deny tool calls; compile code; block on network beyond their budget (1.5 s) |
| **MCP**               | Tool surface, identity resolution, `projects_context` joining, `delegate*` tools, appending notices to tool results                                                           | Launch processes directly (delegates to daemon)                             |
| **External runtimes** | Process execution and thread lifecycles (e.g. T3 Code)                                                                                                                     | Subsumed by 876 (876 observes via Brief claim and runtime adapter)          |

## 3. Identity and lineage resolution

Child executions discover their lineage and assignment without mandatory wrappers
or centralized coordination.

### Resolution order (child side; first hit wins; never blocks)

1. **Managed launch**: `PROJECTS_EXECUTION_ID` + `PROJECTS_DELEGATION_TOKEN` in
   the environment (set by the daemon). Bound to Brief and parent before start.
2. **Inherited parent context**: `PROJECTS_PARENT_SESSION` in the environment.
   Contains an 876 Execution ID (`agex_...`) or a native ref
   `<harness>:<nativeSessionId>`. Optional `PROJECTS_BRIEF_ID` identifies the
   assignment.
   - Claude Code parents export this automatically: the `SessionStart` hook
     appends `export PROJECTS_PARENT_SESSION=claude-code:<session_id>` to
     `$CLAUDE_ENV_FILE`. Every background command, script, or subagent inherits
     it seamlessly.
   - Self-referencing values are detected and ignored.
3. **Process ancestry**: Walk the process ancestors (up to 20 levels; Linux
   `/proc/<pid>/stat`, macOS `ps -o ppid=,lstart= -p`) against the **PID
   registry** (`~/.876/pids/<pid>.json`). The first matching entry with a
   verified start time that is not the process's own harness is adopted as the
   parent. This handles environments that scrub parent environment variables.
4. **Brief claim**: The worker's first MCP call `projects_context({ brief })`
   registers the calling session as an attempt on that Brief under the Brief's
   author/parent Execution. This operates across machines, inside T3 Code
   threads, cloud runners, and Cursor.
5. **None**: Standalone root session (creates or attaches to an Issue and Run) or
   untracked execution if 876 is unconfigured.

### Native refs

`nativeRef = <harnessKey>:<nativeSessionId>[#<agentId>]` where `harnessKey` is
one of `claude-code`, `codex`, `cursor`, `opencode`, `agy`, or `gemini`. Stored
in `Execution.nativeRef` (indexed `(tenantId, nativeRef)`). The API resolves a
parent native ref to the newest open execution with that reference; if none
exists yet, it creates the parent root session first, ensuring the execution tree
remains unbroken.

### Lineage is not Run membership

Lineage (`parentExecutionId`) records who launched whom. A child's Run defaults
to the Brief's Run when assigned, or the parent's Run otherwise. An orchestrator
operating on an Issue in one Run may delegate a Brief assigned to a sub-Issue in
a different Run (or across initiatives); the execution hierarchy remains linked
by `parentExecutionId` across different `runId` values.

## 4. Execution lifecycle

Each Execution has three independent, orthogonal statuses:

| Status          | Stored in                                                                                       | Written by                                                                                                                                                           | Values                                                                                     |
| --------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| **Process**     | `ExecutionRuntimeBinding.runtimeStatus` (`exitCode`, `terminationReason`, `heartbeatAt`, `pid`) | Process owner: daemon (`authority=projects` when launched, `observed` when watching), external runtime adapter (`external`), `SessionEnd` hook when daemon is absent | `pending → starting → connected → running → exited \| lost \| startup_failed \| cancelled` |
| **Work result** | `Execution.reportResult` / `ExecutionReport` (`kind: standard \| recovery`)                     | Worker (the `execution.report` workflow), else synthetic recovery report by daemon / hook / server                                                                         | none, partial, final (+ result markdown text)                                              |
| **Review**      | `Execution.accepted*`                                                                           | Orchestrator or human reviewer                                                                                                                                       | not reviewed, accepted, rejected                                                           |

### Lifecycle rules

- `connected` is set only by the child's own MCP initialize/attach or its first
  hook event. A child that does not connect remains `starting`, then `running`
  with notice "running without an 876 connection" after the startup window
  (default 240 s); it is never killed for lack of connection. If it terminates
  without connecting, its status becomes `startup_failed`.
- **Heartbeats**: The daemon updates `heartbeatAt` every 60 s for live processes
  it owns or observes.
- **Server reconciliation**: Bindings without a heartbeat for > 600 s transition
  to `lost`. Executions with terminal bindings for > 120 s are finalized as
  `failed` (or `completed` if a final report exists), and an idempotent
  synthetic recovery report is filed if missing.
- **Exit finalization**: On process exit, the daemon waits up to 30 s for the
  worker to post its own final report. If none is posted, the daemon generates a
  synthetic recovery report with git diff, scope check, and classified cause,
  posts `runtimeStatus=exited`, and closes the session.

## 5. Delegation paths

Both delegation paths produce identical, first-class records: Brief, child
Execution with `parentExecutionId`, runtime binding, reports, and notices.

### 5.1 Managed path

Invoked via the `delegate.start` workflow or `eight76 delegate` CLI:

1. API creates or reuses the Brief and queues the child Execution.
2. The daemon validates the environment (preflight without model calls), checks
   memory admission, selects an available healthy route, and spawns the worker in
   its own process group.
3. The daemon injects `PROJECTS_EXECUTION_ID`, `PROJECTS_DELEGATION_TOKEN`,
   `PROJECTS_BRIEF_ID`, and `PROJECTS_PARENT_SESSION`.
4. The caller receives status (`starting` or `queued`) and can continue
   immediately (`mode: 'async'`) or wait (`mode: 'wait'`).
5. Related tools: `projects_read resource delegation`, the `delegate.wait` workflow, the `delegate.cancel` workflow.
   CLI commands: `eight76 delegate`, `eight76 wait`, `eight76 children`,
   `eight76 cancel`.

### 5.2 Observed path

Launched by any native command or script (e.g. `claude`, `codex exec`, custom
subagents):

1. The child attaches through context inheritance (`PROJECTS_PARENT_SESSION`),
   process ancestry, or `projects_context`.
2. If running, the daemon observes the registered PID, emits heartbeats, and
   finalizes exit status.
3. If no daemon is active, harness hooks record exit and synthesize minimal
   reports; server reconciliation catches unobserved drops after 10 minutes.

### Sequential re-attempts on the same Brief

Retries reuse the existing Brief. Each attempt is a new Execution linked via
`continuationOfExecutionId` and `continuationNote`. Attempt indices increment
monotonically (`1..N`). Successor Briefs are not minted unless the assignment
itself changes.

## 6. Notifications

Orchestrators are alerted to child milestones without continuous polling:

- **Server-derived notices** (`ExecutionNotice`): Durable records created on
  events such as `child.connected`, `child.unconfirmed`, `child.exited`,
  `child.lost`, `child.report`, `child.question`, `route.suspended`,
  `route.restored`, and `scope.violation`.
- **MCP appender**: Sessions with pending notices have an `876 notices:` block
  appended to their next tool result (cached at 15 s intervals, checked
  immediately after `delegate*` and `session*` calls).
- **Harness hooks**: `PostToolUse`, `UserPromptSubmit`, and `Stop` hooks inject
  terminal notices into Claude Code, Gemini CLI, and Cursor context. Users must
  re-run `eight76 setup` to install the notice-enabled hooks.
- **Blocking wait**: `eight76 wait [taskId|--any]` and the `delegate.wait` workflow block
  until a child reaches a terminal state and exit with a concise JSON or text
  summary.

## 7. Routing and route health

- **Launch profiles** (`~/.876/profiles.json`, managed with `eight76 profiles`):
  Host-local mappings from profile names to harness, model, reasoning effort,
  account, and environment settings.
- **Routing policy** (`profilesByRole`): The tenant routing configuration
  defines fallback sequences of profile names per role (e.g. `implementer`,
  `researcher`, `reviewer`). Hosts resolve names against local profiles.
- **Route health** (`AgentRouteHealth`): Tracks provider status (`healthy` vs
  `suspended`). When quota limits are reached, the daemon parses reset delays
  (e.g. "Resets in 16h20m") and marks the route suspended until `resetAt`.
  Unpinned delegations automatically fall back to the next healthy profile in the
  policy sequence.
- **Execution rules**: Which routes may work on a Brief at all is decided
  before routing reads any quota. See [Execution rules](execution-rules.md).

## 8. Reports and scope safety

Every terminal attempt produces an `ExecutionReport`:

- **Worker reports**: Workers submit markdown via the `execution.report` workflow
  (`status: 'final' | 'partial'`).
- **Synthetic recovery reports** (`kind: 'recovery'`): If a process exits
  without filing a report, the daemon or server generates a recovery report
  including exit cause, redacted output tail, git status diff against launch
  baseline, scope check against `scopePaths` and `forbiddenPaths`, and
  recommended next actions.
- **Scope violations**: Out-of-scope edits are highlighted in the report and emit
  `scope.violation` notices. Files are never automatically reverted.

## 9. Editions and capabilities

Projects is distributed as a single unified CLI and MCP server that adapts to
capabilities advertised by the server (`GET /delivery/runtime-capabilities`):

- `transcriptUpload`: Enabled when server storage and capture policies permit.
- `remoteContinue`: Allows web console or remote runners to resume executions.
- `cloudRunners`: Offloads executions to hosted runner pools.
- `traceRetentionDays`: Specifies retention policies for execution telemetry.
  Community edition resolves all capabilities to local fallbacks; Projects Cloud
  activates managed capabilities without requiring different CLI client binaries.

What the daemon does with them (`cli/src/daemon/session-artifacts.ts`,
`command-channel.ts`, `resume.ts`):

- Capabilities are cached 10 minutes. When a session ends, the daemon adds
  `resume` and `transcriptPath` to the terminal runtime update's metadata
  (path only, never content). It hands the transcript to the existing capture
  path (`876-projects-capture`, which reads, redacts and uploads) only when
  `transcriptUpload`, the organization's `transcriptCapture` feature and a
  project policy of `redacted` or `raw-restricted` all hold. Community never
  uploads content.
- `resume` is `{ harness, nativeSessionId, cwd, command }`: `claude --resume
<id>`, `codex resume <id>`, `cursor-agent --resume <id>`. Other harnesses
  record `resumeUnavailable` instead of a guess. `eight76 resume <executionId>
[--print]` reads it from the session (`runtime.metadata`), checks the cwd and
  runs or prints the command with `PROJECTS_PARENT_SESSION` set to the original
  parent.
- Command channel (contract; the API side belongs to Projects Cloud): with
  `remoteContinue` on, the daemon polls
  `GET /delivery/daemon/commands?hostId=<host>` for `{ id, kind: 'resume',
executionId }`, starts the recorded resume command detached and acknowledges
  with `POST /delivery/daemon/commands/:id/ack`. A command it could not start is
  not acknowledged.

## 10. T3 Code compatibility

- `delegate.start` input fields mirror T3 Code's `delegate_task` specification (`task`,
  `brief`, `role`, `target`, `cwd`, `issue`, `scopePaths`, `forbiddenPaths`,
  `after`, `mode`, `timeoutMs`, `maxRuntimeMs`, `install`, `clientRequestId`).
- Inside T3 Code threads, workers calling `projects_context` automatically join the
  876 Brief and attach their Execution to 876 tracking.
- A launch profile `{ runtime: "t3", environmentUrl, providerInstanceId?, model?,
workspaceStrategy? }` (`eight76 profiles add <name> --runtime t3 --environment-url <url>`)
  routes the delegation to the daemon's T3 runtime adapter
  (`cli/src/daemon/runtimes/t3.ts`). It launches a T3 thread with the worker
  preamble plus `876 brief: <briefId>`, binds the Execution as
  `authority: 'external'`, `provider: 't3'` with `threadRef`/`runRef`, long-polls
  `t3_thread_wait` (at most 10 minutes per call) with heartbeats, and maps
  `completed` → `completed`, `failed`/`rolled_back` → `crashed`,
  `interrupted`/`cancelled` → `canceled`. the `delegate.cancel` workflow calls
  `t3_thread_interrupt`. No local process, preflight or delegation token is used.
- `eight76 t3 connect --url <url> --pairing-code <code>` pairs once. T3 tokens
  expire after 30 days and have no refresh, so an expired or missing token fails
  the launch with `projects/t3-not-connected`. T3 cannot pass env or MCP servers
  to a thread; the worker's Brief claim is the only link back to 876.
- The adapter's observation state is in daemon memory: a daemon restart stops
  observing and cancelling live T3 threads, which the server then reconciles by
  heartbeat staleness.

## 11. Decisions summary

The architecture implements architectural decisions D01 through D18:

- **[D01 — Ledger, not launcher](file:///root/projects/876-projects/plans/agent-delegation/decisions/D01-ledger-not-launcher.md)**:
  876 Projects records work; it does not mandate how processes are spawned.
- **[D02 — Two delegation paths](file:///root/projects/876-projects/plans/agent-delegation/decisions/D02-two-delegation-paths.md)**:
  Managed (`delegate.start`) and observed (native launches) produce identical tracking records.
- **[D03 — Identity by context](file:///root/projects/876-projects/plans/agent-delegation/decisions/D03-identity-by-context.md)**:
  Children discover identity through env inheritance, PID ancestry, or Brief claims.
- **[D04 — Local agent daemon](file:///root/projects/876-projects/plans/agent-delegation/decisions/D04-agent-daemon.md)**:
  A lightweight background process manages process groups, PIDs, and recovery reports.
- **[D05 — Three lifecycle statuses](file:///root/projects/876-projects/plans/agent-delegation/decisions/D05-lifecycle-three-statuses.md)**:
  Process status, work results, and review status are completely decoupled.
- **[D06 — Every attempt has a report](file:///root/projects/876-projects/plans/agent-delegation/decisions/D06-every-attempt-has-a-report.md)**:
  Ungraceful terminations receive synthetic recovery reports with scope diffs.
- **[D07 — Push notifications](file:///root/projects/876-projects/plans/agent-delegation/decisions/D07-push-notifications.md)**:
  Terminal child states and route suspensions push notices into MCP and hook contexts.
- **[D08 — Briefs are reusable assignments](file:///root/projects/876-projects/plans/agent-delegation/decisions/D08-briefs-are-reusable-attempts.md)**:
  Retries attach new Executions to the same Brief instead of minting successor Briefs.
- **[D09 — Lineage separate from Run](file:///root/projects/876-projects/plans/agent-delegation/decisions/D09-lineage-separate-from-run.md)**:
  `parentExecutionId` records launch lineage; a child may execute in a different Run.
- **[D10 — Authorization does not gate planning](file:///root/projects/876-projects/plans/agent-delegation/decisions/D10-authorization-does-not-gate-planning.md)**:
  Creating Goals, Plans, Runs, and Briefs requires only normal workspace access.
- **[D11 — One delegation surface](file:///root/projects/876-projects/plans/agent-delegation/decisions/D11-one-delegation-surface.md)**:
  Legacy supervisors, dispatchers, and PreToolUse launch gates are fully superseded.
- **[D12 — Prebuilt agent tools](file:///root/projects/876-projects/plans/agent-delegation/decisions/D12-prebuilt-agent-tools.md)**:
  All hooks, CLI commands, and MCP servers run prebuilt artifacts; no runtime compilation.
- **[D13 — Routing profiles and route health](file:///root/projects/876-projects/plans/agent-delegation/decisions/D13-routing-profiles-route-health.md)**:
  Host-local profiles, server-side `profilesByRole`, and automatic quota suspension.
- **[D14 — Editions capabilities](file:///root/projects/876-projects/plans/agent-delegation/decisions/D14-editions-capabilities.md)**:
  Features are capability flags; single binary serves Community and Cloud.
- **[D15 — T3 Code compatibility](file:///root/projects/876-projects/plans/agent-delegation/decisions/D15-t3-code-compatibility.md)**:
  Parameters mirror `delegate_task`; Brief claims work seamlessly in external runners.
- **[D16 — Rich 876 usage](file:///root/projects/876-projects/plans/agent-delegation/decisions/D16-rich-876-usage.md)**:
  Every caller sees the same six MCP tools; Goals, Issues, Plans, Decisions, and Briefs are reached through `projects_read` and `projects_write`.
- **[D17 — Clean cuts and data safety](file:///root/projects/876-projects/plans/agent-delegation/decisions/D17-clean-cuts-and-data-safety.md)**:
  Pre-release interfaces are replaced cleanly without breaking historical migrations.
- **[D18 — Orchestrator writes agent text](file:///root/projects/876-projects/plans/agent-delegation/decisions/D18-orchestrator-writes-agent-text.md)**:
  All agent instructions and notices are centrally authored and installed verbatim.
