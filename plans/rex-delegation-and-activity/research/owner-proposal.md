# 876 Projects: Rex Integration, Advisory Delegation and Agent Activity

Prepared for the orchestrator · December 19, 2026 · Draft plan, no repository changes made

## 0. How to use this document

This plan was written without repository access. Statements marked **Existing (reported)** come from an earlier Codex review of `main` and the `plan/rex-execution-runtime` branch, and must be verified against the code before you rely on them. Statements marked **Proposed** are recommendations to reconcile with the repository.

- Extend existing contracts. Do not create a second launch journal, a second harness registry, or a separate WebSocket system for Rex.
- PROJ numbers and D-numbers below are unverified. Renumber the new Decisions against the real Decision register.
- Do not file Issues straight from section 11. Reconcile them first against PROJ-997, PROJ-1002, PROJ-1023 to PROJ-1025, Agent questions and replies, Fleet context and Projects AI observability. Several should extend those Issues rather than duplicate them.
- Section 12 is a code review that is still outstanding.

## 1. Principles

1. **Rex is the operational interface** for agents and terminals: interactive terminals, terminal input, process management, native notifications and immediate agent prompts. The owner will use the Rex mobile app alongside Projects.
2. **Projects is the coordination, intelligence and historical record layer**: the overview (Live View), Goals and Issues, accounts and models, reports, verification evidence and permanent execution history.
3. **The orchestrator makes delegation decisions.** Projects supplies evidence and recommendations. It never refuses a delegation because of an estimate.
4. **Rex owns process facts. Projects owns work completion.** A process exit never completes work by itself.
5. **Unknown is not idle.** Missing or unsupported telemetry is shown as unknown, and a quiet terminal is not a state.
6. **Do not rebuild Rex inside Projects.** No terminal viewer, no raw terminal streaming and no separate agent Inbox unless a product requirement is demonstrated after auditing Rex.

## 2. Why delegation must be advisory

The previous 876 delegation service kept refusing to start sub-agents. It reported low quota from stale or out-of-date quota readings, and it reported memory pressure when there was none. Replacing it with Rex is meant to remove that whole class of failure, and the owner has told the orchestrator so explicitly.

A recommendation is acceptable. A refusal based on an estimate is not. Even if an account has genuinely run out, the real provider error is more authoritative than a stale reading, and it lets the orchestrator make a better second decision.

Required flow: the orchestrator requests a worker, Projects returns context (readings, their ages, warnings, alternatives), the orchestrator decides, Rex attempts execution, and the actual runtime outcome is recorded. There is no hidden admission controller between the orchestrator’s authorized decision and Rex.

## 3. What exists today (Existing, reported: verify)

| Area | Where | Notes |
| --- | --- | --- |
| Rex runtime (merged) | PR #468: `cli/src/runtimes/rex-runner.ts`, `rex-client.ts`, `cli/src/daemon/delegations.ts` | Worker creation, Rex command and event integration |
| Rex launch path (merged) | PR #475: `cli/src/daemon/rex-recipe-launcher.ts`, `launch-recipe.ts`, `cli/src/cli.ts` (delegate path), `mcp/src/delegate-tools.ts`, `sdk/src/delivery/launch-recipe.ts`, `apps/api` delivery routes | Recipe preparation, CLI and MCP delegation |
| Forwarder | `cli/src/runtimes/rex-forwarder.ts` | Observer only. Must not become a scheduler or admission controller |
| Display and trust | `sdk/src/runtime/display-state.ts`, `capabilities.ts`, `trust.ts` | Shared display vocabulary, observer health, evidence trust |
| Gateway usage (open) | PR #476 `feat/gateway-usage-card`: `cli/src/daemon/usage-readers.ts`, `quota-parsers.ts`, `sdk/src/gateway-usage.ts`, `usage-ledger.ts`, `src/features/usage/gateway-usage-card.tsx` | Vercel AI Gateway Token Pass usage |
| Issues | PROJ-995 restart as new attempt · PROJ-997 process state vs activity in Live View · PROJ-1002 usage and fleet context · PROJ-1023 launch reconciliation · PROJ-1024 credential cleanup · PROJ-1025 launch contracts and error classification · PROJ-902 adaptive components | Extend, do not compete |
| Decisions | D01, D02, D07, D12 (live crash-floor memory safeguard, overridable), D15. Phase 5b: nothing restarts automatically |  |
| Rex facts | No event replay in the tested version. `REX_BLOCK` environment identity. Installs on powerhouse and hz-main | T3 Code and direct shell remain supported runtimes |

```ts
// EXISTING (reported) — cli/src/runtimes/rex-forwarder.ts
// The forwarder already handles Rex program status events:
case 'status':
  // forwards to Projects as:
  metadata: {
    rexProgramStatus: { state, kind, progress, id, app, occurredAt }
  }
// Status updates currently use replaceable outbox entries.
```

```ts
// EXISTING (reported) — sdk/src/runtime/display-state.ts
// Display vocabulary includes:
'working' | 'starting' | 'idle' | 'quiet' | 'blocked' | 'needs-approval'
| 'quota-exhausted' | 'telemetry-blind' | 'telemetry-degraded' | 'telemetry-lost'
// sdk/src/runtime/capabilities.ts already computes observer health:
// healthy, blind, degraded, lost, unsupported
```

Check how `quota-exhausted` is produced. It should come from a classified provider failure, not from a usage-ledger reading.

## 4. Decisions to record (Proposed)

| ID | Decision |
| --- | --- |
| D16 Orchestrator decision authority | The orchestrator keeps final authority over authorized model, account and machine selection. Recommendations are advisory. |
| D17 No estimate-based admission control | Quota estimates, historical provider failures, stale resource readings and fleet recommendations cannot independently refuse a delegation. Enforced by types and tests (section 5.2), not by convention. |
| D18 Decision-support failure isolation | Failure of usage collection, fleet telemetry or recommendation generation must not disable delegation. |
| D19 Rex-native operational experience | Prefer Rex for terminal interaction, runtime management and immediate agent communication. Projects does not duplicate these without a demonstrated product requirement. |
| D20 Projects historical authority | Projects keeps significant execution activity, work relationships, task progression, attention events, reports and verification evidence. |
| D21 Selective activity retention | Capture meaningful activity transitions, not terminal output or every runtime event. |
| D22 No duplicate attention requests | When an interaction is handled in Rex, Projects reflects the observed state and does not require a second response. |

## 5. Goal A: Delegation reliability and decision support

### 5.1 What may and may not prevent delegation

| Condition | Behaviour |
| --- | --- |
| Stale or missing quota reading, or collector unavailable | Warn and proceed |
| Quota appears exhausted according to a reading | Warn and proceed |
| An earlier real provider failure on that account | Warn with its timestamp, proceed |
| High memory utilization, stale or missing memory reading, heavy CPU, many workers running | Warn and proceed |
| Another account or machine looks more suitable | Recommend the alternative |
| Model not supported by the chosen harness | Reject: `invalid-config` |
| Delegation grant missing or exceeded | Reject: `unauthorized` |
| Execution credentials invalid | Reject: `invalid-credentials` |
| Duplicate active Execution attempt | Reconcile and return the existing worker (not a rejection) |
| Rex unreachable | Return the actual runtime error |
| Live available memory below the D12 crash floor | Existing D12 safeguard. It must use a live measurement taken at launch, never a cached snapshot, and be overridable with one explicit flag that is recorded on the Execution |
| Provider actually rejects the worker | Record the real failure and let the orchestrator decide |

### 5.2 Make D17 structural

```ts
// PROPOSED — sdk/src/delivery/delegation-operation.ts (suggested location; reuse an existing equivalent if present)
type DelegationRejectReason =
  | 'unauthorized'
  | 'invalid-config'
  | 'invalid-credentials'
// Deliberately no 'quota', 'memory' or 'capacity'. Adding one requires a new Decision.

type DelegationOperationState =
  | 'prepared'
  | 'launching'
  | 'waiting-for-dependency'
  | 'running'
  | 'binding-pending'
  | 'launch-uncertain'
  | 'rejected'
  | 'failed'

interface DelegationOperationResult {
  executionId: string
  operationId: string
  attemptNumber: number
  state: DelegationOperationState
  rejectReason: DelegationRejectReason | null // non-null only when state === 'rejected'
  runtime: {
    provider: 'rex' | 't3' | 'none'
    machineId: string | null
    blockRef: string | null
    pid: number | null
  }
  warnings: DelegationWarning[]
  failure: DelegationFailure | null
  fleetContext: FleetContext | null
}
```

This is an operation-state contract, not a replacement for the existing Execution status model. Rules:

- `delegate.start` must never read usage evidence, host evidence or candidate output in a code path that can reject.
- A successful `delegate.start` means a worker started, or an explicitly requested dependency wait was accepted. It must never mean that a JSON recipe was printed. Check `eight76 delegate` in `cli/src/cli.ts` and `mcp/src/delegate-tools.ts` for any path that prints a recipe without starting a Rex worker.
- The CLI, MCP tools and SDK return the same semantics.

### 5.3 Usage evidence

```ts
// PROPOSED — extends the usage ledger (cli/src/daemon/usage-readers.ts, usage-ledger.ts)
interface AccountUsageEvidence {
  accountRef: string
  lastReading: {
    usedPercent: number | null
    observedAt: number
    resetsAt: number | null
  } | null
  freshness: 'fresh' | 'stale' | 'unknown'
  collectorHealth: 'healthy' | 'failed' | 'unsupported' | 'unknown'
  lastProviderFailure: { kind: string; occurredAt: number } | null
  // Optional provider-reported pace warning, always labelled as a projection
  paceProjection: { exhaustsBeforeResetAt: number | null; observedAt: number } | null
}
// There is no canLaunch, allowed or permitted field. This is deliberate.
```

- Three separate facts: what the provider last reported, whether that is still fresh, and whether the collector is working. A failed collector must not refresh the age of an old reading.
- A reset time that has passed must never be shown as a refilled allowance. Show it as reset time passed, reading unverified.
- Display the reading and its age, for example 83% used, 4 minutes ago. Never display a verdict such as Delegation permitted: Yes. Even a yes is admission-control language.
- Several gateway accounts stay separate. Do not sum amounts across a window.

### 5.4 Host resource evidence

```ts
// PROPOSED — advisory only; Rex can transport probes but is not assumed to provide every metric
interface HostResourceEvidence {
  machineId: string
  observedAt: number
  freshness: 'fresh' | 'stale' | 'unknown'
  collectorHealth: 'healthy' | 'failed' | 'unsupported' | 'unknown'
  memTotalMb: number | null
  memAvailableMb: number | null // MemAvailable, not 'free'
  memoryPressureAvg10: number | null // PSI, /proc/pressure/memory
  swapActivity: 'none' | 'minimal' | 'heavy' | 'unknown'
  cgroupMemoryLimitMb: number | null
  recentOomEvents: { occurredAt: number; scope: 'host' | 'cgroup' | 'process' }[]
  runningWorkerCount: number | null
}
```

High utilization alone is not memory pressure, because Linux uses spare memory for the filesystem cache. Use MemAvailable, pressure stall information, cgroup limits and OOM events. Only the D12 crash floor, measured live at launch, may act on memory, and it is overridable.

### 5.5 Candidates and recommendations

```ts
// PROPOSED
interface DelegationRequirements {
  taskType: 'implementation' | 'research' | 'review' | 'verification' | 'documentation'
  complexity: 'low' | 'medium' | 'high'
  repository?: string
  preferredHarness?: string
  preferredModel?: string
  preferredAccount?: string
  preferredMachine?: string
  requiredCapabilities?: string[]
  estimatedMemoryMb?: number // a hint: changes warnings only, never rejects
  estimatedDurationMs?: number
  allowRemoteExecution?: boolean
  allowAccountFallback?: boolean
}

interface DelegationCandidate {
  harness: string
  model: string
  accountRef: string | null
  machineId: string | null
  evidence: {
    kind: string
    summary: string // e.g. 'reported 83% used'
    observedAt: number
    freshness: 'fresh' | 'stale' | 'unknown'
    uncertain: boolean
  }[]
  warnings: DelegationWarning[]
  // Deliberately absent: allowed, canLaunch, blocked
}
```

Proposed MCP tools: `delegate.candidates`, `delegate.start`, `delegate.inspect`. Proposed CLI: `eight76 delegate candidates --issue <id>`. Audit the existing MCP tool registry before adding or renaming anything.

- Return candidates with evidence, timestamps and uncertainty. Do not show a single Recommended badge unless every piece of evidence is fresh. Order neutrally or by the orchestrator’s stated preference.
- The recommendation service must degrade independently. If it is down, or finds no candidate, explicit account, model and machine selection still works.
- Division of labour: the orchestrator understands task complexity and chooses the model. Projects supplies the model catalog, account usage, fleet and machine conditions, and authorization. Rex supplies reachability, process inventory, remote execution and terminal bindings. Rex is not the model router.

### 5.6 Idempotent launch

Use an operation identifier plus Execution attempt identity. If an orchestrator repeats a launch after a timeout, return the existing operation and reconcile the Rex runtime instead of starting another process. This extends PROJ-1023. Do not add a second launch journal. Invariant: one managed worker per active attempt.

### 5.7 Dependencies and waiting

```ts
// PROPOSED
type DependencyCondition =
  | 'process-exited' | 'process-exited-successfully' | 'report-submitted'
  | 'verification-passed' | 'work-completed' | 'human-approved' | 'pull-request-merged'

type DelegationWaitCondition =
  | 'child-exited' | 'child-completed' | 'attention-required' | 'report-submitted'
  | 'all-children-completed' | 'dependency-satisfied' | 'timeout'
```

| Condition | Authority |
| --- | --- |
| Process exited, exit code zero | Rex |
| Report submitted, work completed | Projects |
| Verification passed | Verification service |
| Human approved | Authorized user |
| Pull request merged | GitHub integration |

Rex can wait on process termination (the current plan converts explicit dependencies into `rex wait` followed by `rex run`), but a process exit cannot satisfy higher-level work dependencies, such as waiting for Phase 5b to merge. Waits support timeouts, cancellation and structured results, and prefer events to polling. Because Rex has no event replay, a reconnecting consumer reconciles current process facts and retained exit information before resuming a wait. Do not introduce an implicit global queue.

### 5.8 Parent-child status

First check whether the existing Run and parent-child Execution records already represent groups of workers. Do not add a new entity (a DelegationGroup, for example) unless they cannot. Proposed operations: `delegate.status`, `delegate.children`, `delegate.wait`. A group failure must not terminate unrelated workers unless the orchestrator explicitly asks for that policy.

### 5.9 Parity gate before legacy removal

Phase 10 deletes the legacy launcher. It must not proceed until each capability group is verified on Rex or explicitly retired by a Decision: Authorization, Context, Routing, Environment, Execution (launch, cancel, maximum runtime, memory cap), Coordination, Recovery, Evidence, Interaction and Compatibility (Rex, T3, direct shell). Runtime capability discovery should report what the installed version actually supports:

```ts
// PROPOSED — sdk/src/runtime/capabilities.ts or delegation-capabilities.ts
interface RuntimeDelegationCapabilities {
  launch: boolean
  inspect: boolean
  wait: boolean
  cancel: boolean
  terminalCapture: boolean
  terminalInput: boolean
  remoteExecution: boolean
  activityReporting: boolean
  nativeSessionResume: boolean
  processExitEvidence: boolean
  runtimeReconciliation: boolean
  dependencyWaiting: boolean
}
```

## 6. Goal B: Agent activity and historical intelligence

### 6.1 Audit Rex mobile first (gate)

Before building anything that overlaps with Rex, answer these against the installed Rex version and its mobile app:

- Does Rex mobile already provide an Inbox or notifications for agent questions, approvals and finished processes?
- Does Rex expose an event when a question is answered or an approval is resolved, and can Projects observe it?
- Is there a deep link to a session or block that Projects can open?
- Which program status values does the installed version emit?
- Can current status be recovered by inspecting a block after a reconnect?

The answers gate the timeline entries about resolved questions, the attention records and the open-in-Rex links.

### 6.2 State dimensions

Five independent facts, combined by one display projection (not five competing statuses): process state (is the OS process alive), agent activity (what the agent is doing), observation state (can Projects currently observe it), work state (the state of the assigned Issue) and attention state (does a human or orchestrator need to respond).

```ts
// PROPOSED
type AgentActivity =
  | 'initializing' | 'thinking' | 'working' | 'reading' | 'editing' | 'running-command'
  | 'testing' | 'waiting-for-provider' | 'waiting-for-input' | 'waiting-for-approval'
  | 'blocked' | 'idle' | 'finishing' | 'unknown'

type ObservationState = 'connected' | 'stale' | 'unreachable' | 'unsupported' | 'unknown'
```

Show detailed activity (thinking, editing, testing) only when a supported source reports it explicitly or it maps reliably from a structured harness event. Extend `sdk/src/runtime/display-state.ts` as the shared authority for Live View, Fleet and session details. Do not replace it (PROJ-997).

### 6.3 Normalizing Rex program status

```ts
// PROPOSED — suggested location sdk/src/runtime/activity-facts.ts
interface AgentActivityFact {
  eventId: string
  executionId: string
  attemptId: string
  machineId: string
  source: 'rex-program-status' | 'harness-hook' | 'native-event' | 'projects-mcp' | 'runtime-process'
  activity: AgentActivity
  detail: string | null
  progress: number | null
  operationId: string | null
  occurredAt: number
  receivedAt: number
  confidence: 'direct' | 'corroborated' | 'inferred'
}
```

Reuse existing agent activity schemas where possible. Preserve unknown Rex status values as diagnostic evidence and never convert them into invented activity states. The current forwarder coalesces status through replaceable outbox entries, which suits a current-state snapshot but can lose a transition such as working to waiting for approval. Distinguish four delivery classes using the existing outbox: replaceable activity snapshots (repeated progress is coalesced), durable significant transitions, terminal lifecycle facts, and attention requests. After a disconnect, try to recover current status by block inspection. If that is not supported, mark the last activity stale. Never keep showing an old working state.

### 6.4 Harness adapters

- **Claude Code**: reuse the existing hook integration. Map session start, prompt submitted, tool started and completed, file edited, command running, permission requested, agent waiting, turn completed and session ended into the normalized vocabulary, with human-readable detail such as Editing launch-recipe.ts.
- **Codex**: reuse the existing event and session integration. Map turn, reasoning, command execution, file changes, approval request, task update and session end into the same vocabulary.
- **OpenCode and others**: capability-based. A harness that only supports process observation must still appear in Live View as Process: Running, Activity: Unknown. It must never be excluded or classified idle.
- Optionally publish coarse status back to Rex through its supported protocol. Do not inject terminal control sequences into unsupported output modes.

```ts
// PROPOSED — extend the existing adapter architecture, do not create a second registry
interface HarnessActivityAdapter {
  harness: string
  capabilities(): ObserverCapabilities
  normalize(event: unknown, context: ActivityContext): AgentActivityFact[]
  supportsInteractiveMessaging(): boolean
  supportsNativeResume(): boolean
}
```

### 6.5 Precedence and attempt isolation

| Situation | Display result |
| --- | --- |
| Confirmed process exit | Exited |
| Process unreachable | Unreachable, last activity kept as historical |
| Explicit approval request | Needs approval |
| Explicit agent question | Waiting for input |
| Active tool operation | Working, with operation detail |
| Fresh program busy status | Working |
| Explicit idle event | Idle |
| No supported activity source | Unknown |
| Stale activity event | Last known activity, marked stale |
| Quiet terminal | No automatic state change |

Every activity event belongs to one Execution attempt. A delayed event from attempt 1 must never overwrite attempt 2’s current activity, and history stays attached to the right attempt.

### 6.6 Task progress

First audit the existing task and TODO ingestion code and reuse its contract. If it does not cover the need, use this shape:

```ts
// PROPOSED
interface ExecutionTask {
  id: string
  executionId: string
  attemptId: string
  nativeTaskId: string | null
  title: string
  state: 'pending' | 'in-progress' | 'completed' | 'failed' | 'canceled'
  position: number
  source: 'harness' | 'orchestrator' | 'projects'
  startedAt: number | null
  completedAt: number | null
  updatedAt: number
}
```

Keep three kinds of progress separate: agent task progress (reported by the harness), execution progress (lifecycle) and work progress (the Issue or Plan phase). Six of six agent tasks done does not complete the Issue. A real percentage is shown with its source. A structured task list gives completed divided by total. Otherwise use an indeterminate indicator. Never invent percentages from elapsed time or tokens.

### 6.7 Execution timeline (selective retention)

| Store in Projects | Do not store |
| --- | --- |
| Worker started, exited, restarted | Every terminal keystroke or redraw |
| Agent began working, changed task, completed a task | Every generated token |
| Agent requested input, resumed after input | Entire terminal scrollback (by default) |
| Approval requested, and resolved when observable |  |
| Model or account failure |  |
| Significant tool operations (selectively) |  |
| Execution report, verification evidence |  |

This gives a durable per-attempt history (worker started, tasks registered, clarification requested, verification passed, report submitted, process exited with code 0) that outlives the terminal session and supports comparing models and investigating slow Issues. Entries such as question resolved in Rex exist only if the 6.1 audit shows Rex exposes them.

### 6.8 Live View stays an overview

- Counts (working, needs input, finished), the delegation tree for an orchestrator and its workers, current activity and task progression per worker.
- Use the existing real-time infrastructure and the adaptive components from PROJ-902 and PROJ-997. The frontend consumes normalized Projects events, never a direct connection to Rex. Fleet keeps respecting the product module registry.
- Add an open-in-Rex link to a session or block only if 6.1 shows a workable deep link.
- Do not build an interactive terminal viewer.

### 6.9 Attention without duplicating Rex

| Event | Preferred destination |
| --- | --- |
| Agent needs terminal input, requests interactive approval, finishes a process | Rex (with a Projects record) |
| Issue needs review, report submitted, pull request ready, Goal completed, dependency resolved | Projects Inbox |
| Execution failure affecting assigned work | Projects Inbox |
| Historical agent question | Projects execution timeline |

If the user answers a question in Rex, Projects records the question, its resolution and that the worker resumed, where observable, and does not ask for a second answer. An orchestrator must never auto-approve a permission escalation beyond its delegated authority. Defer a dedicated agent Inbox until the Rex audit is done.

## 7. Deferred or not to be built

| Item | Decision |
| --- | --- |
| Automatic model or account router | Replace with decision support |
| Resource-based scheduler or any admission control from estimates | Prohibited (D17) |
| Automatic account switching | The orchestrator decides |
| Dedicated terminal viewer, raw terminal streaming, persistent terminal recording | Defer. Use Rex |
| Full agent messaging interface, interrupt controls | Defer pending the Rex audit |
| Separate agent Inbox | Avoid duplication |
| Automatic stall recovery | Do not introduce. Phase 5b: nothing restarts automatically. Stall detection, if added later, only reports suspected stalled and never confirmed failed |

## 8. Regression tests

Mandatory before the legacy launcher is removed:

| Scenario | Required outcome |
| --- | --- |
| Quota reading 45 minutes old and exhausted | Launch attempted, warning returned |
| Quota collector failed, or account usage unknown | Launch attempted |
| Account recently hit a real quota failure | Warning with timestamp, launch permitted |
| High memory utilization but sufficient MemAvailable | Launch attempted |
| Fleet or host snapshot stale | Launch attempted |
| Recommendation service down, or no candidate | Delegation still works with explicit selection |
| Orchestrator ignores the recommendation | Requested worker starts |
| Type check: `rejected` reason set | Only unauthorized, invalid-config, invalid-credentials |
| Rex actually fails to start the worker | Accurate runtime failure |
| Worker exits on provider quota | Actual failure recorded |
| Concurrent duplicate launch, launch response lost | One worker, existing operation returned |
| `delegate.start` and `eight76 delegate` | A worker starts, never only a printed recipe |
| Dependency process exits unsuccessfully | Success-dependent work does not start |
| Process exits but no report submitted | Work not completed automatically |

Activity:

| Scenario | Required outcome |
| --- | --- |
| Rex process running, no activity support | Activity unknown, not idle |
| Terminal quiet | No fabricated idle state |
| Fresh approval event | Needs approval |
| Observer stops reporting, or forwarder disconnects | Stale or lost observation, worker not marked ended |
| Delayed event from an old attempt | Current attempt unaffected |
| Duplicate status events | Deduplicated |
| All agent tasks completed | Issue state still independently governed |
| Rex server restarts | Previous attempt marked lost, not continued |
| Agent answers a question in Rex | Projects records the resolution if observable |
| API temporarily unavailable | Critical events delivered after recovery |

Validate manually on powerhouse and hz-main with synthetic processes and throwaway sessions first. Do not restart a production Rex server containing real workers just to test recovery.

## 9. Reliability and performance invariants

| Invariant | Requirement |
| --- | --- |
| Attempt identity | Every runtime operation and activity event targets a specific attempt |
| Authority | Rex owns process facts, Projects owns work completion |
| Event ordering and durability | Older events never overwrite newer facts, critical events survive a temporary API failure |
| Secrets | Never persist credentials in Rex snapshots. Failed credential cleanup is detected and retried (PROJ-1024) |
| Delivery | Start, exit and attention events are durable and immediate. Significant activity changes are event-driven. Repeated progress is coalesced. Heartbeats and machine snapshots are periodic. Terminal output is on demand |
| Compatibility | T3 Code and direct shell keep working |

Benchmark with 10, 25 and 50 concurrent workers before raising default event frequencies. A proposed target of under 2 seconds for activity and task updates on a healthy connection is an engineering target, not a measurement.

## 10. Open questions to verify

- Rex mobile: Inbox, notifications, deep links and interaction events (section 6.1).
- The program status values and the status-recovery options in the installed Rex version.
- Whether any current code path refuses a launch on a usage reading, memory reading or worker count (see section 12).
- How `quota-exhausted` in the display state is produced today.
- Whether existing Run and parent-child Execution records cover worker groups.
- Whether existing task and TODO ingestion already provides the `ExecutionTask` contract.
- The full harness adapter inventory and any open PRs that overlap this plan, which were not verified.

## 11. Candidate Issues and sequencing

About 18 candidates, subject to reconciliation with the existing roadmap.

**Goal A: Delegation reliability and decision support**

1. A01 Audit legacy delegation parity before Phase 10 (gate)
2. A02 Enforce advisory-only quota and resource policy (D16 to D18, enumerated reject reasons, regression tests)
3. A03 Normalize usage freshness and collector health
4. A04 Expand live environment evidence
5. A05 Expose delegation candidates and alternatives
6. A06 Unify CLI, MCP and SDK delegation results
7. A07 Explicit dependency conditions and event-driven waiting
8. A08 Parent-child delegation status

**Goal B: Agent activity and historical intelligence**

1. B01 Audit Rex mobile and native interaction capabilities (gate)
2. B02 Normalize Rex program status events
3. B03 Extend existing harness activity adapters
4. B04 Activity freshness and attempt isolation
5. B05 Capture significant execution activity transitions
6. B06 Normalize harness tasks and TODOs
7. B07 Task progression in Live View
8. B08 Historical execution timeline
9. B09 Rex session navigation where supported
10. B10 Record agent attention without duplicating Rex Inbox

Sequence: A01 to A04 and B01 first, because they cover the failure that motivated this work and decide the scope of the rest. Then A05 to A08 and B02 to B04. B05 to B10 depend on the outcome of B01.

## 12. Outstanding code review (findings only, do not push)

The earlier Codex pass produced this plan but no file-and-line findings. Run this review in `876-workspace/876-projects`. For each finding give the file:line, the concrete failure scenario and a fix.

**1. Merged on main: PR #468 and PR #475.** Look for:

- workers left running but marked failed or crashed
- env files containing secrets that are not removed
- Rex failures misclassified
- `delegate.start` or `eight76 delegate` paths that print a recipe without starting a Rex worker
- missing test coverage
- (Proposed addition) any path in the Rex launch or delegate code that refuses or downgrades a launch because of a usage reading, memory reading or worker count

**2. Open PR #476 (`feat/gateway-usage-card`).** Files: `cli/src/daemon/usage-readers.ts`, `quota-parsers.ts`, `sdk/src/gateway-usage.ts`, `usage-ledger.ts`, `src/features/usage/gateway-usage-card.tsx`. Check:

- window length is derived only from `started_at` and `resets_at`
- amounts are unrounded and never summed across a window
- monthly allowance, balance and total are handled
- `token_pass` absent or null is handled
- a 402 with a not-covered response is treated as a model error, not as quota
- a reset time that has passed is never shown as refilled
- several gateway accounts are kept separate
