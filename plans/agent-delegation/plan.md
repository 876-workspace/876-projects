# Agent delegation: ledger, daemon and attach-by-context

|                   |                                                                                                                        |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Status            | Approved direction (user, 2026-11-08). Implementation in progress, phase by phase.                                     |
| Repository / tree | `/root/projects/876-projects` (Projects Community), main worktree                                                      |
| Branch            | `feature/agent-delegation` (created from `main` at `06e5664d`)                                                         |
| Tracking          | This folder only. 876 Projects is **not** used to track this run (user instruction).                                   |
| Workers           | Launched manually by the user, one phase per worker, all in the main worktree.                                         |
| Orchestrator      | Claude Code session that wrote this plan; reviews every report, fixes issues, appends a review section to each report. |
| Naming rule       | No "V2" naming anywhere (code, docs, branches). Pre-release: clean cuts, no compatibility shims (see D17).             |

Folder layout:

```
plans/agent-delegation/
├── plan.md                      ← this file: architecture, contracts, phases, resume guide
├── briefs/
│   ├── 00-shared-rules.md       ← rules every worker follows (read first)
│   ├── 01-prebuilt-agent-tools.md
│   ├── 02-ledger-lifecycle-and-lineage.md
│   ├── 03-attach-by-context.md
│   ├── 04-agent-daemon.md
│   ├── 05-managed-delegation-and-routing.md
│   ├── 06-orchestrator-notifications.md
│   ├── 07-guidance-profiles-and-docs.md
│   ├── 08-remove-superseded-delegation.md
│   ├── 09-edition-capabilities-and-resume.md
│   ├── 10-t3-code-runtime.md
│   └── 11-incident-replay-suite.md
├── decisions/                   ← one file per decision, D01–D18 (canonical record)
├── guidance/                    ← every agent-facing text of this run, written by the orchestrator (D18)
├── tools/report-watch.sh        ← the orchestrator's report/idle watcher (§21)
└── reports/                     ← one report per phase, written by the worker: NN-<slug>-report.md
```

---

## 1. Summary

876 Projects stops being a mandatory **launcher** and becomes the **ledger** of agent work. Any agent, started by any means — `codex exec`, `claude -p`, Claude Code's Agent tool, T3 Code's `delegate_task`, Cursor, a shell script — works normally. When 876 is configured, the agent attaches itself to its parent and its assignment (Brief) and is recorded; when 876 is not configured, nothing happens and nothing breaks.

The responsibilities the old launcher took off the AI (environment checks, model selection, process ownership, liveness, failure classification, recovery evidence, telling the orchestrator what happened) move into a small, optional, local **agent daemon** (`eight76 daemon`). The daemon never blocks or gates anything: it watches every agent process it learns about (launched by it or not), knows within seconds when one exits, writes a recovery report when a worker left none, suspends routes that hit a quota, and pushes notices to the orchestrator.

The server-side record model (Goals, Issues, Plans, Runs, Executions, Briefs, Reports, RunTasks) stays and is used **more**, not less: every delegation gets a Brief, orchestrators are encouraged to create Goals, Issues, Plans and Decisions whenever they help organize work (D16). What is removed is ceremony on the _launch path_: the PreToolUse gate, launch-time-only Brief binding, successor Briefs for retries, same-Run parent rules, "implement" grants for planning records, and the six parallel delegation mechanisms.

## 2. Evidence: why the current design fails

From the incident logs of 2026-11-07/08 (15+ launches, ~2 h, zero accepted phase outputs at 23:15 UTC) and from reading the code on `main` (`06e5664d`):

| Symptom                                                               | Root cause in code                                                                                                                                                                                                                                                                                                                         |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Launches fail before the worker exists; OOM; "did not connect"        | `/root/.local/bin/eight76` and `876-projects-mcp` rebuild themselves with `tsup` (DTS on) when any `cli/src`, `mcp/src` or `sdk/src` file is newer than `dist`; the DTS build needs >2 GB and OOMs on the 7 GB host; a failed rebuild leaves `dist` stale so every hook call starts another rebuild. `cli/tsup.config.ts` has `dts: true`. |
| Each launch is fragile                                                | `cli/src/launch.ts:855-1031` (`launchAgent`): create execution → mark running → issue delegation token → register observer → mint observer credential, all sequential network calls before spawn; any failure aborts the launch.                                                                                                           |
| Direct launches are impossible                                        | `cli/src/integration/hook-run.ts:39` (`delegationDenial`) + `:987` deny every `codex`/`claude`/`agy`/… Bash launch that is not `eight76 agent run`.                                                                                                                                                                                        |
| Cross-Run delegation fails                                            | `apps/api/src/modules/delivery/delivery.execution-service.ts:185` (`resolveDelegationDepth`) rejects a parent from another Run (`projects/execution-parent-run-mismatch`).                                                                                                                                                                 |
| Six ways to delegate, agents pick wrong                               | `eight76 agent run`, `worker_delegate`, `delegation_prepare`+`delegation_bind`, `execution_delegate`, `dispatch_enqueue`/`dispatch_start`, hook-observed subagents; guidance (`sdk/src/guidance/agent-instructions.ts:39`) has to explain all of them.                                                                                     |
| Planning blocked                                                      | `mcp/src/work-authorization.ts:12-21`: `runs_create`, `run_steps_create`, `run_tasks_create`, `execution_create` require an `implement`/`fix` grant on the Issue.                                                                                                                                                                          |
| Orchestrator tools missing                                            | default MCP profile `agent` (`mcp/src/tool-policy.ts`) lacks `goal_create`, `plan_create`, `runs_create`, `briefs_create`, `decisions_create`, …                                                                                                                                                                                           |
| Worker shown running 35 min after it ended; dead worker read as alive | Liveness is server activity only (`sdk/src/types/agent-sessions.ts:148`, active < 2 min, idle < 15 min, then stalled) and auto-end happens after **one hour** of silence (`agent-session.repository.ts:167`). Nothing that owns the process reports its death. The orchestrator fell back to `pgrep`, which matched its own shell.         |
| Quota exhausted for 82 min unnoticed                                  | Exit classification exists (`cli/src/end-reason.ts`, `USAGE_LIMIT` regex) but its result only lands in the dead worker's own record; nothing marks the route unavailable or tells the orchestrator.                                                                                                                                        |
| Workers exit without a report; work only in the tree                  | No component guarantees a terminal record; `session_update` even warns about "unfinished children" the orchestrator killed.                                                                                                                                                                                                                |
| Retries multiply Briefs                                               | Brief binds only at launch; retries need a successor Brief (`predecessorBriefId`, `lineageKind`).                                                                                                                                                                                                                                          |
| Report body invisible                                                 | `mcp/src/format.ts:932` `formatExecutionReport` prints a one-line header; the body is only in structured content.                                                                                                                                                                                                                          |
| Misleading flag                                                       | `eight76 agent run --timeout` is a total-runtime cap (SIGTERM), not a startup timeout.                                                                                                                                                                                                                                                     |
| T3 Code conflict                                                      | T3 Code's server owns provider processes (orchestration-v2: command → committed intent → effect worker launches); outside agents start threads through T3's own MCP (`delegate_task`, `t3_thread_launch`). A design in which 876 must own the launch cannot coexist with it.                                                               |

Most failures came from the delivery machinery and protocol, not model capability. Fix the machinery, shrink the protocol, then add smarter routing.

## 3. Review of the other drafts (ChatGPT "Delegation Reliability Redesign"/"Orchestration & Delegation V2", earlier Claude "Delegation V2 plan")

Adopted:

- Separate **process status**, **work result** and **review status** (D05).
- Explicit lifecycle state machine; a worker that never connected is never shown as working.
- Synthetic, clearly labelled recovery reports that never claim unobserved checks (D06).
- One runtime owner per execution; 876 never launches a duplicate of an externally owned execution (D15).
- A single `delegate` call; idempotent through `clientRequestId` (D11).
- Failure-specific handling (table in §9) and bounded retries; no automatic identical retry after a non-transient failure.
- Model IDs validated, never guessed; quota discovered → route suspended → fallback (D13).
- Scope classification of the diff at exit; flag out-of-scope changes, never silently accept them.
- Resource-aware admission on the 7 GB host.
- Report body in text output; prebuilt tools; planning without an implement grant.
- Fault-injection replay of the incident log as the release gate (Phase 11).

Changed or rejected:

- **"Extend the existing dispatcher/supervisor as the foundation"** (ChatGPT): rejected. That keeps 876 as the mandatory launch owner and keeps the PreToolUse gate, which is exactly what conflicts with T3 Code and with personal (non-876) use. The daemon replaces the per-launch supervisor and the dispatch queue; their good parts (exit classification, MCP probe, version probe, harness adapters) are reused as library code.
- **Keep legacy tools for advanced use** (both): rejected (D11, D17: pre-release, clean cuts).
- **Specialist roles (architecture, coordination, documentation agents) as P0** (ChatGPT): deferred. `role` is a field on `delegate` and a routing key; no new grant system now.
- **`work_join` as a new tool** (Claude): folded into `brief_context`, which becomes the one worker entry call (D08).
- **Rename `--timeout` to `--max-runtime`** (Claude): moot; `agent run` is removed. The daemon names the cap `maxRuntimeMs` and reports "killed by maxRuntimeMs".
- Neither draft addressed **how a child launched by any means identifies its parent**. That is the core of this plan (D03).

## 4. Principles

1. **Never gate, never kill what you did not start.** No 876 component blocks a launch or terminates a process it does not own. (The daemon may kill only processes it launched, and only for `cancel` or `maxRuntimeMs`.)
2. **Fail open.** If the API, the daemon or the MCP is unavailable, the agent still runs; records catch up later.
3. **One writer per fact.** The process owner writes process status; the worker writes its report; the orchestrator (or user) writes review status; the server derives notices from durable transitions.
4. **Push, don't poll.** Orchestrators learn about terminal child states from notices injected into their next tool result or turn, or by blocking on `eight76 wait`.
5. **Rich records, cheap operations.** Every delegation is a Brief and an Execution; Goals, Issues, Plans and Decisions are encouraged; none of that is a prerequisite for launching.
6. **No paid probes.** Preflight never invokes a model.
7. **No compiling at runtime.** Hooks, MCP and the daemon run prebuilt artifacts only.

## 5. Target architecture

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
 │ brief_context│  │ PROJECTS_PARENT_SESSION│ · exit classification            │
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
          and, optionally, a daemon runtime adapter that mirrors T3 thread state (Phase 10)
```

Component responsibilities:

| Component             | Owns                                                                                                                                                                       | Never does                                                                          |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| API (ledger)          | Durable records; lineage; attempts; derived session state; notices; route health; reconciliation of lost processes; capabilities                                           | Launch processes                                                                    |
| Agent daemon          | Processes it launched; watching registered pids; exit classification; recovery reports; scope diff; admission; route-health observation; local wait/events; offline outbox | Block or deny launches; kill processes it did not launch; compile code; call models |
| Hooks                 | Session presence and activity (existing); env propagation; pid registration; launch-intent notes; notice injection (Claude Code)                                           | Deny tool calls; build; wait on network beyond their budget                         |
| MCP                   | Tool surface; identity resolution; `brief_context` join; `delegate*` tools; appending notices to results                                                                   | Launch processes itself (asks the daemon)                                           |
| External runtime (T3) | Its own processes and threads                                                                                                                                              | — (876 observes)                                                                    |

## 6. Identity and lineage (D03, D09)

### 6.1 Resolution order (child side; first hit wins; never blocks)

1. **Managed launch**: `PROJECTS_EXECUTION_ID` + `PROJECTS_DELEGATION_TOKEN` in env (set by the daemon). Already bound to Brief and parent.
2. **Inherited parent context**: `PROJECTS_PARENT_SESSION` in env. Value is either an 876 execution id (`agex_…`) or a native ref `<harness>:<nativeSessionId>`. Optional `PROJECTS_BRIEF_ID` names the assignment.
   - Claude Code parents export it automatically: the SessionStart hook appends `export PROJECTS_PARENT_SESSION=claude-code:<session_id>` to `$CLAUDE_ENV_FILE` (verified in Claude Code docs: SessionStart hooks get `CLAUDE_ENV_FILE`; its lines run before every later Bash command). Every `codex exec`, `claude -p`, `agy`, script the orchestrator runs inherits it with no wrapper.
   - A value equal to the session's own native ref is ignored (self-reference guard).
3. **Process ancestry**: walk the process's ancestors (≤ 20 levels; Linux `/proc/<pid>/stat`, macOS `ps -o ppid=,lstart= -p`) and look each pid up in the **pid registry** `~/.876/pids/<pid>.json`; the first entry whose recorded start time matches and that is not the process's own harness is the parent. Covers harnesses that scrub env (Codex excludes `*KEY*/*SECRET*/*TOKEN*` by default; ours has none of those, but other launchers may scrub everything).
4. **Brief claim**: the worker's first MCP call `brief_context({ brief })` registers the calling session as an attempt on that Brief, under the Brief's author/parent execution. Works across machines, inside T3 Code threads, cloud agents, Cursor.
5. **None**: standalone root session (existing behaviour: root sessions create/attach their own Issue and Run), or nothing at all if 876 is not configured.

Known limitation (documented, accepted): Claude Code subagents share their parent's `CLAUDE_ENV_FILE`, so a CLI launched from inside a Claude subagent links to the root session, not the subagent. The PreToolUse launch intent (§6.4) carries `agent_id` so the API can refine the parent when present.

### 6.2 Native refs

`nativeRef = <harnessKey>:<nativeSessionId>[#<agentId>]` where `harnessKey` is a `HookHarness` value (`claude-code`, `codex`, `cursor`, `opencode`, `agy`, `gemini`). Stored on `Execution.nativeRef` (new nullable column, indexed `(tenantId, nativeRef)`). The API resolves a native-ref parent to the newest open execution with that `nativeRef`; if none exists yet, it creates the parent's root session first (same path as a root `session_start`), so the tree is never broken.

### 6.3 Pid registry (`~/.876/pids/<pid>.json`)

```json
{
  "pid": 12345,
  "startTime": "1731100000123",
  "harness": "claude-code",
  "nativeSessionId": "…",
  "nativeRef": "claude-code:…",
  "executionId": "agex_…|null",
  "cwd": "/root/projects/876-projects",
  "registeredAt": 1731100000456
}
```

Written atomically (tmp + rename) by the SessionStart hook (and by the daemon for processes it launches). `startTime` is field 22 of `/proc/<pid>/stat` (clock ticks since boot) on Linux, `ps -o lstart=` epoch on macOS — it protects against pid reuse. Stale entries (process gone or start time differs) are deleted by readers and by the daemon. Shared code lives in the SDK (`sdk/src/agent-lineage.ts`, export `@876/projects/agent-lineage`) so hooks, MCP and daemon use one implementation. Reference implementation of the ancestry walk: `git show ccd174f2:apps/projects-mcp/src/capture/host-ancestry.ts`.

### 6.4 Launch intents (observe, never deny)

The Claude Code PreToolUse `Bash` hook keeps the existing shell parser (`launchesDelegate` in `hook-run.ts`) but only **records** a launch intent `{ toolUseId, at, harness, cwd, agentId? }` in the parent's local session state (`launches`, already used for the Agent tool) and returns no decision. When the child attaches within 10 minutes, the hook/API pairs them, so the parent's tree shows the child immediately with the right description.

### 6.5 Lineage is not Run membership (D09)

`parentExecutionId` records who launched whom. A child's Run is the Brief's Run when it has a Brief, otherwise the parent's Run. One orchestrator execution may have children in several Runs (the editions work spans Community and Cloud Runs). The ancestry walk keeps the cycle check and depth bound and drops the same-Run check.

## 7. Lifecycle (D05)

Three independent statuses per Execution:

| Status      | Stored in                                                                                                   | Written by                                                                                                                                                            | Values                                                                                     |
| ----------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Process     | `ExecutionRuntimeBinding.runtimeStatus` (+ `exitCode`, `terminationReason`, `heartbeatAt`, `pid`, `hostId`) | process owner: daemon (`authority=projects` when it launched, `observed` when it only watches), external runtime adapter (`external`), SessionEnd hook when no daemon | `pending → starting → connected → running → exited \| lost \| startup_failed \| cancelled` |
| Work result | `Execution.reportResult` / `ExecutionReport` (status `final`/`partial`, kind incl. `recovery`)              | worker (`execution_report_submit`), else daemon/hook/server synthetic recovery report                                                                                 | none, partial, final (+ result text)                                                       |
| Review      | `Execution.accepted*` (existing)                                                                            | orchestrator or user                                                                                                                                                  | not reviewed, accepted, rejected                                                           |

Rules:

- `connected` is set only by the child's own MCP initialize/attach or its first hook event — never by the launcher. A child that never connects is `starting`, then `running` with notice "running without an 876 connection" after the startup window (default 240 s); it is **not killed** for that (the old launcher killed and lost work). If it exits without connecting: `startup_failed` with the classified cause.
- Heartbeat: the daemon updates `heartbeatAt` every 60 s for live processes it owns or watches.
- Server display (`agentSessionState`): binding terminal → `ended` immediately; binding non-terminal with `heartbeatAt` older than 180 s → `stalled` (reason "process not confirmed"); otherwise existing activity rules.
- Server reconciliation: binding non-terminal and `heartbeatAt` older than 10 min → binding `lost`, execution finalized `failed` with end reason `lost`, server-written recovery report (no diff available), notice `child.lost`. The one-hour activity auto-end stays as the last resort for executions with no binding.
- Exit finalization (daemon): on exit, wait up to 30 s for the worker's own final report; if none, write the recovery report (diff + scope + cause); then post `runtimeStatus=exited` with exit code and classified end reason; then end the session if the worker did not.

## 8. Delegation paths (D02)

Both paths produce identical records (Brief, child Execution with `parentExecutionId`, runtime binding, reports, notices).

### 8.1 Managed — "take the work off the AI"

`delegate` (MCP) / `eight76 delegate` (CLI) → API `POST /delivery/delegations` (creates or reuses the Brief, creates the queued child Execution; idempotent by `clientRequestId`) → daemon `launch` (preflight, admission, route choice, spawn in its own process group with `PROJECTS_EXECUTION_ID`, `PROJECTS_DELEGATION_TOKEN`, `PROJECTS_BRIEF_ID`, `PROJECTS_PARENT_SESSION`) → lifecycle above.

Contract (field names mirror T3 Code's `delegate_task` so an agent fluent in one is fluent in the other):

```ts
delegate({
  task?: string            // required unless brief is given; becomes the Brief body
  brief?: string           // existing Brief id to (re)attempt
  title?: string
  role?: 'implementer' | 'researcher' | 'reviewer' | 'verifier' | 'planner' | 'documenter' // default implementer
  target?: { profile?: string; harness?: string; model?: string; effort?: string }
  cwd?: string
  issue?: string           // issue key/id for a new Brief's Run context
  scopePaths?: string[]; forbiddenPaths?: string[]
  after?: string[]         // execution ids that must be terminal first
  mode?: 'async' | 'wait'  // default async
  timeoutMs?: number       // wait only; default 600000, max 1800000; timeout never cancels
  maxRuntimeMs?: number    // hard cap; process group killed when exceeded; reported as such
  continuationNote?: string// for a re-attempt of an existing Brief
  install?: boolean        // run `pnpm install --frozen-lockfile` first when the only preflight failure is workspace-not-installed
  clientRequestId?: string // idempotency
}) → {
  taskId: string           // = executionId
  executionId: string; briefId: string; runId: string
  status: 'queued'|'starting'|'running'|'completed'|'partial'|'failed'|'cancelled'|'startup_failed'|'lost'
  workState: 'working'|'waiting'|'done'|'none'
  profile?: string; harness?: string; model?: string
  summary?: string; reportId?: string
  latestTerminalStatus?: string; latestTerminalAt?: string; latestTerminalReason?: string
  hasPendingQuestion: boolean
  waitTimedOut?: boolean
}
```

Companions: `delegation_status({ taskId? })` (one child or all children of the caller), `delegation_wait({ taskId? | any: true, timeoutMs })`, `delegation_cancel({ taskId, reason? })`. CLI: `eight76 delegate`, `eight76 wait`, `eight76 children`, `eight76 cancel`.

If the daemon cannot be reached and cannot be auto-started, `delegate` still creates the Brief and Execution and returns `status: queued` plus a ready-to-run native command that carries `PROJECTS_BRIEF_ID`/`PROJECTS_PARENT_SESSION` — the observed path then attaches it.

### 8.2 Observed — "launch however you like"

Any native launch. The child attaches through §6. If the daemon is running, the child's SessionStart hook registers its pid; the daemon watches it, heartbeats, detects exit, writes the recovery report if needed. Without a daemon, the child's SessionEnd hook writes a minimal recovery report and terminal status; a `kill -9` without daemon is caught by server reconciliation after 10 min.

Retry: launch again with the same `PROJECTS_BRIEF_ID` (or `delegate({ brief })`). Each attempt is a new Execution on the same Brief with optional `continuationOfExecutionId`/`continuationNote` (D08). No successor Briefs unless the assignment itself changes.

## 9. Failure handling (daemon, managed path)

| Failure                                                         | Detection                                                                                 | Handling                                                                                                                                                                                                                                                                                                                                     |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Missing build / stale tools                                     | `eight76 doctor`, daemon start                                                            | Typed error naming the build command; never builds itself (D12)                                                                                                                                                                                                                                                                              |
| Workspace not installed (`package.json` without `node_modules`) | preflight                                                                                 | `workspace-not-installed` before any model runs; `delegate --install` opt-in runs `pnpm install --frozen-lockfile`                                                                                                                                                                                                                           |
| Invalid model id                                                | preflight vs harness model list (cached 24 h) + AI catalog                                | `invalid-model` listing valid ids; route marked `invalid-model`                                                                                                                                                                                                                                                                              |
| Harness missing / not logged in                                 | preflight (`--version`, optional free auth-status command per profile)                    | `harness-unavailable` / `auth-required`                                                                                                                                                                                                                                                                                                      |
| Route suspended (quota)                                         | route health                                                                              | Explicit target → `route-suspended` with `resetAt` and the next healthy profile; no target → next healthy profile in the policy                                                                                                                                                                                                              |
| Quota hit during run                                            | exit classification (`USAGE_LIMIT`) + reset-time parsing                                  | Route suspended until `resetAt` (parsed, else +60 min); notice `route.suspended` to orchestrators; recovery report. When the delegation had **no explicit target**, exactly one automatic fallback attempt on the same Brief with the next healthy profile; never for an explicit target, never more than once, never for non-route failures |
| Never connects                                                  | startup window                                                                            | Notice; keep running; `startup_failed` only if it exits unconnected                                                                                                                                                                                                                                                                          |
| Silent exit, no report                                          | exit + 30 s grace                                                                         | Recovery report with diff + scope + cause; notice `child.exited`                                                                                                                                                                                                                                                                             |
| Out-of-scope edits                                              | diff vs baseline at exit, Brief globs                                                     | Listed in report, notice `scope.violation`; **never auto-reverted**                                                                                                                                                                                                                                                                          |
| Process killed externally / crash                               | exit code/signal                                                                          | Classified (`interrupted`, `crash`, `oom` when `dmesg`-free heuristics: signal 9 + no cancel)                                                                                                                                                                                                                                                |
| Daemon restart mid-run                                          | journal replay                                                                            | Re-adopt live pids by start time; vanished → `lost` with recovery report                                                                                                                                                                                                                                                                     |
| Duplicate launch                                                | `clientRequestId` + one active managed attempt per Brief per host unless `parallel: true` | Return existing attempt                                                                                                                                                                                                                                                                                                                      |
| Low memory                                                      | admission (`MemAvailable` < profile `minMemoryMb`, default 1500)                          | Stay `queued` with notice "waiting for memory"; start when available                                                                                                                                                                                                                                                                         |

## 10. Notifications (D07)

- **Server-derived notices** (`ExecutionNotice` table) on durable transitions: `child.connected`, `child.unconfirmed` (still not connected after the startup window), `child.exited`, `child.lost`, `child.report`, `child.question` (access request / pending approval), `route.suspended`, `route.restored`, `scope.violation`. Recipient: the parent execution (route notices: every open execution that has had a child in the last 24 h).
- **MCP**: every tool result for a session with unseen notices gets a short `Notices:` block appended (≤ 5 lines + "N more: delegation_status"); delivered notices are marked seen. Checked at most every 15 s per session (cached), immediately after `delegate*` calls.
- **Claude Code hooks**: `PostToolUse` (sync entry, all tools, only when the session has open children per local state; 1.5 s budget, daemon socket first, API second), `UserPromptSubmit` and `Stop` return the same block as `additionalContext`; `Stop` uses it so the turn continues once to act on unseen terminal notices (never blocks twice for the same notices).
- **Blocking wait**: `eight76 wait [taskId|--any] [--timeout]` exits on the next terminal child event and prints one JSON/text line. Orchestrators run it in the background (Claude Code `run_in_background`) and are woken when it exits. `delegation_wait` is the MCP equivalent.
- **Route notices** solve "quota exhausted for 82 min unnoticed": the first quota exit suspends the route and every active orchestrator sees it at its next tool call.

## 11. Routing, profiles and route health (D13)

- **Launch profiles** (host-local, `~/.876/profiles.json`, edited with `eight76 profiles`): name → `{ harness, account?, model, effort?, env?, args?, minMemoryMb?, authCheck?, maxRuntimeMs? }`. Example: `claude2-sonnet-medium = { harness: "claude", account: "claude2", model: "sonnet", effort: "medium", env: { CLAUDE_CONFIG_DIR: "/root/.claude-account2" } }`. The headless command template per harness comes from `HARNESS_LAUNCH_PROFILES` (`sdk/src/ai-catalog/seed/harnesses/launch-profiles.ts`) and the existing harness adapters (`cli/src/harnesses/*`).
- **Routing policy** (server, existing `Tenant.agentRoutingPolicy`, `sdk/src/agent-configuration.ts`): extended with `profilesByRole: Record<role, string[]>` (ordered fallbacks). Hosts resolve names to local profiles; unknown names are skipped.
- **Route health** (server table `AgentRouteHealth`, cached by the daemon): scope `{ harnessKey, account?, model? }` (null = all), status `suspended|healthy`, reason `quota|auth|invalid-model|startup`, `resetAt`, detail, observedAt. Reset parsing: "Resets in 160h28m", "try again in …", "retry after N seconds", "resets at <time>"; unknown → +60 min. After `resetAt` the route is eligible again; the next real launch confirms (no paid probe).

## 12. Reports and scope (D06)

Recovery report (`ExecutionReport.kind = "recovery"`, `status = "partial"`, or `"failed"` with no changes; `sourceRef = "daemon:recovery:<executionId>"` for idempotency; title prefixed "Recovery report (synthetic)"):

```
## Exit          cause, exit code/signal, duration, classified end reason, output-tail excerpt (≤ 20 lines, secrets redacted via redactSecrets)
## Changes       diff stat vs baseline; changed paths (≤ 200) excluding pre-existing user changes
## Scope         in scope / outside scopePaths / forbiddenPaths hits; shared-tree warning if other attempts were active in the same cwd
## Last activity last session activity text and time from the API
## Checks        "No checks were observed by the daemon." (never claims tests)
## Next action   one of: re-attempt same Brief (continuation), review partial diff, fix environment (named), wait for route reset (time)
```

Baseline: at launch/registration in a git work tree, record `HEAD` and `git status --porcelain=v1 -z` plus `git hash-object` of already-dirty files; at exit, changed paths = paths whose status or content hash differs. Out-of-scope paths are reported and raise `scope.violation`; nothing is reverted automatically.

`execution_report_get` text output includes the full body (Phase 01).

## 13. Authorization (D10)

Per-Issue authorization records stay as provenance (who allowed what, with evidence) and as prohibitions agents must honour, but they no longer gate creating planning/tracking records: `runs_create/update`, `run_steps_create/update`, `run_tasks_create/update`, `execution_create` (all roles) and Brief creation need only normal workspace write access. `verification_*` and `github_merge` gates are unchanged (out of scope). Launches are not server-gated; the user's instructions to the orchestrator are binding, as always.

## 14. Editions (D14)

- **Community** gets everything in this plan: ledger changes, hooks, MCP, the daemon, profiles, routing, route health, notices, recovery reports, local `eight76 resume`.
- **Hosted (Projects Cloud)** features are server **capabilities** advertised by `GET /v1/organizations/:organizationId/delivery/runtime-capabilities` → `{ transcriptUpload, remoteContinue, cloudRunners, traceRetentionDays }`. Community resolves all to off; Cloud turns them on through its providers entry (`PROJECTS_PROVIDERS_ENTRY`, see `docs/architecture/035-projects-editions.md`). One public CLI/daemon serves both editions and switches behaviour on the advertised capabilities (no hosted-only client).
  - Transcript upload for sessions (existing `AgentTranscript`/capture endpoints) runs only when `transcriptUpload` is on **and** the org feature `transcriptCapture` and the project capture policy allow it.
  - Remote continue: the daemon records `{ harness, nativeSessionId, cwd, resumeCommand }` on the runtime binding metadata for every session (Community uses it locally via `eight76 resume <executionId>`); Hosted adds a command channel so the web app can ask a daemon (or a cloud runner) to resume.
  - Cloud runners and the Cloud-side implementations live in the 876 monorepo (`packages/projects-hosted`) and are a follow-up outside this run (§19).
- No existing tables are dropped or moved in this run (data safety; D17).

## 15. T3 Code compatibility (D15)

1. `delegate` mirrors T3's `delegate_task` contract (§8.1).
2. Inside T3, orchestrators use T3's own `delegate_task` (T3 owns the processes). If the child loads the 876 MCP, its first call `brief_context({ brief })` attaches it. The task text carries the Brief id (`876 brief: impbrf_…`).
3. Phase 10 verifies from T3's source which providers load user MCP/hook config, then adds an optional daemon runtime adapter that talks to T3's MCP as an outside agent: launch with `t3_thread_launch`, bind the execution (`authority: external`, `provider: t3`, `threadRef/runRef`), mirror state with `t3_thread_wait`/`t3_thread_read`, cancel with `t3_thread_interrupt`. 876 never launches a duplicate for an externally owned execution.

## 16. Data model changes (all additive; Phase 02 unless noted)

| Change                                                                                 | Purpose                                     |
| -------------------------------------------------------------------------------------- | ------------------------------------------- |
| `Execution.nativeRef String?` + index `(tenantId, nativeRef)`                          | resolve native-ref parents, dedupe attaches |
| `Execution.continuationOfExecutionId String?`, `Execution.continuationNote String?`    | attempts on one Brief                       |
| `ExecutionRuntimeBinding.pid Int?`, `hostId String?`, `heartbeatAt BigInt?`            | process liveness                            |
| `ExecutionRuntimeBinding.authority` accepts `observed`; `runtimeStatus` uses §7 values | lifecycle (strings, no enum migration)      |
| `ExecutionReport.kind` accepts `recovery`                                              | synthetic reports                           |
| `AgentRouteHealth` table (Phase 05)                                                    | route suspension                            |
| `ExecutionNotice` table (Phase 06)                                                     | orchestrator inbox                          |
| `Tenant.agentRoutingPolicy` JSON gains `profilesByRole` (Phase 05)                     | routing                                     |

Migrations follow repo practice in `apps/api/prisma/migrations/` (timestamped folder, `migration.sql`); never edit or delete existing migrations.

## 17. Surfaces removed (Phase 08)

CLI: `eight76 agent run`, `eight76 agent dispatch`, `eight76 agent __supervise` and their modules (`cli/src/launch.ts` launch flow, `supervisor.ts`, `dispatch-supervisor.ts`, `delegation.ts`, `auto-routing.ts` if unused) — reusable parts (exit classification, version/MCP probes, harness command builders, secret redaction) are moved into daemon modules first (Phases 04/05). MCP tools: `worker_delegate`, `delegation_prepare`, `delegation_bind`, `delegation_runtime_update`, `execution_delegate`, `dispatch_config`, `dispatch_enqueue`, `dispatch_list`, `dispatch_retry`, `dispatch_start`, `delegation_token_create`, `delegation_token_revoke`, `orchestration_status` (replaced by `delegation_status`). API routes only those tools used (`delegation-prepare`, claims exchange, dispatch queue), **except** endpoints the daemon now uses (execution create/update, delegation tokens, runtime-binding, runtime-update). Tables (`RunDispatch*`, `DelegationClaim`) are left in place; dropping them needs the user's explicit go (D17). Guidance, docs and tests referencing removed surfaces are updated in the same phase.

## 17a. Agent-facing text and live guidance (D18)

Every text an agent reads that this run adds or changes is written by the orchestrator in `guidance/` and installed verbatim by the phase that owns the code (index and install map: `guidance/README.md`). Workers never write agent-facing text; gaps become `TODO(guidance)` and are filled during review.

Live guidance already exists on `main` (verified 2026-11-08): guidance artifacts are versioned in the API with canary/stable/rollback (PR #100); running MCPs pick up a newly published version within about 60 s and announce it in the next tool result (PR #107); Cloud edits them in Console → Server Guidance (monorepo #943), Community through the API. Seeds in `sdk/src/guidance/*.ts` arrive as drafts on API deploy (cards auto-publish; Console edits are never overwritten). Not live: the MCP's startup instructions (bundled `MCP_CHARTER` + profile defaults), tool descriptions, hook lines, prompts, notices and error messages — those need a release. This run does not change that mechanism and does not add a central code folder for default texts.

## 18. Phases

| #   | Brief                                   | What                                                                                                                                                                                                                                                | Depends on | Size | Can run in parallel with |
| --- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ---- | ------------------------ |
| 01  | `01-prebuilt-agent-tools.md`            | Repo-owned wrappers that never compile; build script with provenance; doctor checks; remove PreToolUse deny; report body in text                                                                                                                    | —          | S    | 02                       |
| 02  | `02-ledger-lifecycle-and-lineage.md`    | API/SDK: lineage ≠ Run, native refs, attempts + `brief_context` join endpoint, runtime-binding lifecycle + heartbeat + reconciliation, derived state, planning without implement gate, `recovery` report kind                                       | —          | L    | 01                       |
| 03  | `03-attach-by-context.md`               | SDK `agent-lineage` (env, native refs, pid registry, ancestry); hooks: `CLAUDE_ENV_FILE` export, pid registration, launch intents, parent resolution; MCP identity resolution and `brief_context` join                                              | 02         | M    | —                        |
| 04  | `04-agent-daemon.md`                    | `eight76 daemon`: socket protocol, journal, outbox, pid watcher, managed process manager, exit classification, baseline/diff/scope, recovery reports, admission, heartbeat; CLI `daemon`, `wait`, `children`, `cancel`; hooks auto-start + register | 02, 03     | L    | —                        |
| 05  | `05-managed-delegation-and-routing.md`  | API `POST /delivery/delegations`; MCP `delegate`/`delegation_status`/`delegation_wait`/`delegation_cancel`; CLI `delegate`, `profiles`; preflight; routing policy `profilesByRole`; `AgentRouteHealth` + quota reset parsing + fallback             | 04         | L    | —                        |
| 06  | `06-orchestrator-notifications.md`      | `ExecutionNotice` + derivation; MCP notice appending; Claude Code PostToolUse/UserPromptSubmit/Stop injection; Codex/others coverage                                                                                                                | 05         | M    | —                        |
| 07  | `07-guidance-profiles-and-docs.md`      | Rewrite agent/worker/orchestrator guidance (rich 876 use, both paths); default MCP profile includes organizing tools; docs: domain model, delivery lifecycle, mcp-agent-guide, capture contracts                                                    | 06         | M    | —                        |
| 08  | `08-remove-superseded-delegation.md`    | Remove `agent run`/dispatch/supervisor and the old MCP tools/routes; update tests                                                                                                                                                                   | 07         | M    | —                        |
| 09  | `09-edition-capabilities-and-resume.md` | Runtime capabilities endpoint + provider slot; daemon capability-gated transcript upload; resume metadata + `eight76 resume`; Cloud follow-up spec                                                                                                  | 08         | M    | 10                       |
| 10  | `10-t3-code-runtime.md`                 | T3 source spike → decision update; optional daemon `t3` runtime adapter against a fake T3 MCP                                                                                                                                                       | 08         | M    | 09                       |
| 11  | `11-incident-replay-suite.md`           | Fault-injection suite replaying every incident with fake harnesses; real-harness smoke checklist                                                                                                                                                    | all        | M    | —                        |

Run phases in order. Only 01∥02 and 09∥10 touch disjoint files; everything else shares the tree and must start after the previous phase's report has been reviewed (the orchestrator fixes issues before the next phase starts, so phases never build on unreviewed work).

## 19. Out of scope for this run

- Cloud-side implementations in the 876 monorepo (transcript storage UI, remote-continue command channel consumer, cloud runners, team-shared profiles). Phase 09 writes their spec into its report.
- Dropping dispatch/claim tables; editing historical migrations.
- Live view redesign; module catalog; unrelated edition phases (the editions handoff in the monorepo stays paused on delegation, see `/root/projects/876/EDITIONS-STATUS-2026-11-08.md`).
- Specialist role presets and grants (`role` exists only as a field and routing key).
- Deployment. Nothing in this run is deployed; production migrations need the user's go.

## 20. How the user launches a phase

Use any harness/model; recommended tiers: L phases on the most capable available model at medium effort; S/M phases on a standard model. Launch in `/root/projects/876-projects` on branch `feature/agent-delegation`. Prompt (replace `NN-slug`):

```
You are implementing one phase of the agent delegation plan in /root/projects/876-projects
(branch feature/agent-delegation; do not switch branches).
Read plans/agent-delegation/briefs/00-shared-rules.md, then plans/agent-delegation/plan.md
sections 5–17, then plans/agent-delegation/briefs/NN-slug.md, and implement that brief completely.
Before you stop for any reason (done, blocked, out of context, out of quota), write
plans/agent-delegation/reports/NN-slug-report.md using the template in 00-shared-rules.md.
```

## 21. Orchestrator review protocol

The orchestrator session keeps `plans/agent-delegation/tools/report-watch.sh watch` running in the background (state in `~/.local/state/agent-delegation-report-watch/`). It exits with one line on the first actionable event: `REPORT READY` (a new or changed `*-report.md`, after report and tree have been quiet for 2 min) or `IDLE` (the tree changed, then stayed unchanged for 20 min with no report — the silent-exit case). Around a review: `report-watch.sh review-start` (ignore the orchestrator's own edits), then `report-watch.sh ack <report>` and `report-watch.sh review-end`, then restart `watch`. For each report:

1. Read the report; `git status` and `git diff --stat`; read the diff of the phase's scope paths; check for changes outside the brief's scope.
2. Run the brief's verification commands that fit the host (see shared rules §6); record command, result, observed/not-run.
3. Fix defects directly (small) or write a continuation note into the report and ask the user to relaunch the phase (large).
4. Append `## Orchestrator review` to the report: verdict (accepted / accepted with fixes / needs continuation), fixes made, checks run, follow-ups for later phases.
5. Tell the user the phase is reviewed and which phase to launch next.
6. Commits (user, 2026-11-08): after accepting a phase, commit exactly that phase's files (plus its report and any plan edits) on `feature/agent-delegation`, so only the phase currently in progress stays uncommitted. Never push without the user's go. No AI attribution lines.

## 22. Release gate

Phase 11's replay suite must pass every scenario in its table; MCP typecheck must pass; unit suites for CLI, MCP, SDK and the touched API modules must pass; the real-harness smoke (one `claude -p` child and one `codex exec` child launched natively from a Claude Code orchestrator) must show: attach without a wrapper, notice on exit within 10 s, recovery report when the child is killed. Types for web/API/SDK cannot be checked on this host (see shared rules); state that explicitly in the final report.

## 23. Risks and open questions

| Risk / question                                                   | Mitigation / owner                                                                                                                   |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Daemon becomes a new single point of failure                      | Fail-open everywhere; hooks and MCP talk to the API directly when the socket is absent; server reconciliation catches lost processes |
| Hook latency (8 s budget; notices in PostToolUse)                 | Sync PostToolUse entry only when the session has open children; socket call first (ms), API ≤ 1.5 s, cache 15 s                      |
| Pid reuse / container pid namespaces                              | Start-time check; registry entries keyed by pid + start time; ancestry stops at pid 1                                                |
| Multiple workers in one tree make diff attribution approximate    | Report flags "shared tree"; recommend one active attempt per cwd (admission warns)                                                   |
| `CLAUDE_ENV_FILE` semantics change upstream                       | Ancestry fallback covers it; doctor checks the variable reaches a Bash command                                                       |
| T3 children may not load the 876 MCP                              | Phase 10 spike; adapter mirrors T3 state without needing the child's cooperation                                                     |
| Transcripts become hosted-only although tables exist in Community | Capability gate only; no data or table changes; owner may revisit (D14)                                                              |
| Removing dispatch queue loses dependency scheduling               | `delegate.after` + daemon queue covers it on one host; cross-host scheduling is a Cloud runner concern                               |

## 24. Resume guide (for a new session)

1. `cd /root/projects/876-projects && git switch feature/agent-delegation && git status`.
2. Read this file, then `decisions/`, then the reports in order; the last report's `## Orchestrator review` says what is next.
3. Phases without a report have not run (or died silently — check `git status` for unreported edits in that phase's scope and treat them as partial work to review).
4. If you are the orchestrator, restart the watcher in the background: `plans/agent-delegation/tools/report-watch.sh watch` (see §21). Its state survives sessions; reports already acknowledged are not reported again.
