# Live view

Status: Phase 1 implementation contract, 2026-10-25.
Live is a snapshot of assigned work, not a transcript or remote control.
No model calls are needed to collect or display presence.

## Ownership and existing implementation

- Projects owns policy, persistence and projection in `src/server`.
- Next.js, MCP and CLI are adapters of the same session API.
- A Run is an attempt at an Issue; an Execution is one agent's participation.
- RunTasks hold semantic plan progress, assigned to an Execution.
- A Goal remains its own entity and groups Issues toward a result.
- Cycles schedule Issues; they do not group agent sessions.
- No new Live entity, native checklist store or parallel progress model.
- `agent-sessions` maps Execution session metadata to session trees.
- `harness-sessions` identifies native connections and authorization context.
- `agent-capture` links transcript artifacts to Executions and Run segments.
- Captured telemetry is diagnostic evidence, never proof of completion.
- `delivery` owns Run/Execution provenance and reports.
- `run-tasks` owns semantic tasks and execution attempts.
- `cli/src/integration` binds native ids and mirrors supported hooks.
- MCP instructions are exported through `mcp/src/agent-instructions.ts`.
- Existing delivery lifecycle, domain model and vocabulary remain authoritative.

## Workflow taxonomy

| Workflow                 | Run                               | Executions                                    | RunTasks / rendering                                   |
| ------------------------ | --------------------------------- | --------------------------------------------- | ------------------------------------------------------ |
| Solo                     | One Issue attempt                 | One root                                      | Root's own tasks and card                              |
| Parallel orchestration   | One shared Run                    | Root plus parent-linked workers               | Tasks owned by their assignees; one root card          |
| Sequential chain         | One shared Run                    | Root plus sequential workers                  | Execution order forms a timeline inside the root       |
| Dynamic fan-out          | One shared Run                    | Workers may create descendants                | Preserve immediate parents; all remain inside the root |
| Cross-harness delegation | Same Run                          | Daemon-launched child with scoped credentials | Child's harness/model/tasks; one root card             |
| Machine/cloud handoff    | Same attempt unless scope changes | Successor Execution with explicit provenance  | Future device identity; history remains on Run         |

Every non-root Execution belongs to its root's Run.
Delegation never creates a fresh Issue or unrelated Run.
The server rejects incompatible parent/run relationships at write boundaries.
Native same-harness children use SubagentStart/Stop where available.
Cross-harness children use `eight76 delegate` (or the `delegate.start` workflow) and scoped delegation tokens.
Absent hooks or the daemon, explicitly pre-created workers receive the parent's brief.
Workers must not reuse the parent's identity or write its todos.
The parent retains responsibility for aggregate verification and final reporting.

## Tree projection

Return one top-level card per Run's canonical root Execution.
Prefer an explicit depth-zero parentless root; ties use earliest start then id.
Do not infer a root by title, harness or model.
A row missing its parent link attaches to the canonical root of its Run.
A cross-Run parent link is invalid and must not connect separate Run trees.
Break malformed cycles deterministically within the Run.
A worker-only result without its root cannot become an independent Live card.
Preserve all descendants, including ended ones, inside the root's details.
Filtering a tree never promotes a child to a root.
An ended root is not retained in Live merely because a worker is still open.
Collapsed cards show only root identity, stage, progress and worker rollup.
The rollup uses child model marks and `N agents · x live · y done`.
The counts include the root; the avatar stack represents children.
Expand to see current workers, nested descendants and finished workers.
Each worker owns a separate expandable todo list.
Keep root todos distinct from aggregate worker counts.

## Scale and query budget

Capture uses hooks and authenticated server activity, with no model inference.
Collapsed cards defer worker/task DOM until first expansion.
Rollups cap visible model marks at five and show an overflow count.
Progress rendering has a bounded number of segments and ticks.
The existing endpoint caps returned roots at 200 (Home asks for five).
Phase 1 still reads session-enabled Run history before slicing roots.
For thousands of Runs, Phase 2 must page candidate roots in the repository,
then batch-fetch only their descendants, tasks and reports.
Do not paginate individual workers into independent root cards.
Large expanded trees will need incremental rendering or virtualization.
These are explicit scale follow-ups, not a claim of load-tested capacity.

## What starts a presence

A presence starts with work, not connection establishment.
Qualifying starts are:

1. Explicitly claim/start work on an Issue.
2. Write a first nonempty plan/todo against an Issue or Goal.
3. Make the first edit in an authorized work context.

Planning against an Issue is work and shows stage Planning.
An explicit `projects_session start` is a claim of work, with an assignment title.
Without an existing Issue it creates the durable Issue/Run as today.
A Goal-linked plan uses an Issue on that Goal, not a Goal-as-Issue alias.
SessionStart may discover identity and persist a local binding without a card.
UserPromptSubmit never creates a card or publishes private prompt text.
Chatting, read-only exploration, test-only and unrelated sessions stay absent.
A generic todo without work context must not publish unrelated chat.
Installed project scope is the existing minimum authorization for hook todo starts.
Phase 2 strengthens issue/goal/edit context through normalized adapters.
No prose-generating model call determines whether work started.

## Native-session identity and reuse

One native harness session maps to one open presence at a time.
Binding identity includes organization, harness and exact native session id.
Do not use prompt ids, request ids, turn ids or titles as session identity.
Local binding changes are serialized with the existing native-session state lock.
Prompt events reuse the bound Execution and record authenticated activity.
MCP and CLI share the same binding; manual starts bind only root responses.
Child starts must never replace the caller's root binding.
Duplicate start events must not create another Issue/Run/Execution.
A delegated environment's `PROJECTS_EXECUTION_ID` binds its pre-created child.
Delegation credentials cannot create fresh root work.
Stable server harness-session source references remain idempotent.
Phase 1 tests repeated prompts and concurrent native hook calls.
Recovery after local-state loss must use exact server native identity in Phase 2.

When the user switches to a different Issue within one native session:

1. End the previous Execution and close its Run attempt without claiming success.
2. Record the handoff/scope-change reason on that attempt.
3. Open the new Run/Execution against the explicitly selected Issue.
4. Atomically replace the binding; subsequent prompts reuse the new presence.

This explicit scope-switch adapter is Phase 2; never guess from chat text.

## Server-observed presence lifecycle

Use `lastServerActivityAt`, falling back to start/create time.
Authenticated session API traffic is activity; transcript telemetry is not.
Reading the dashboard must not refresh the displayed agent's timestamp.
UI clocks may age an existing snapshot but cannot establish completion.

| Age since server activity  | State          | Placement                 |
| -------------------------- | -------------- | ------------------------- |
| Less than 2 minutes        | Live / active  | Live                      |
| 2 to less than 15 minutes  | Quiet / idle   | Live                      |
| 15 to less than 60 minutes | Lost / stalled | Runs, or collapsed Recent |
| 60 minutes or more         | Auto-ended     | Runs                      |

The two existing thresholds stay compatible with `agentSessionState`.
The auto-end threshold is one hour, measured from last real server activity.
Lazy read reconciliation uses existing transactions; no cron infrastructure.
Guard updates by tenant, open status and current activity cutoff.
Concurrent fresh activity must win over an old read snapshot.
Expiry uses existing `cancelled` outcome as the abandoned equivalent.
The summary explicitly states inactivity, not user cancellation or success.
Do not mark unfinished tasks completed on expiry.
Never convert telemetry loss into successful Run or Issue completion.
Closed, canceled, deleted or archived Issues have no open Live presences.
Issue closure must be enforced by server reconciliation, not browser hiding.
Issue lifecycle timestamps are the owning service's closure evidence.
Closing one Issue does not end sessions on another Issue.
Reopening an Issue does not resurrect ended Executions.
Explicit end and known process termination still take precedence over timeouts.
Lost and ended sessions remain available through Runs/history filters.
Phase 1 uses Runs/history rather than adding another Recent data store.

## Stages

Fixed display vocabulary:

| Stage          | Derivation                                            |
| -------------- | ----------------------------------------------------- |
| Planning       | First plan or explicit planning claim before edits    |
| Researching    | Observed research activity in authorized work context |
| Designing      | Design artifact work or declared design step          |
| Implementing   | First edit / implementation task                      |
| Verifying      | Observed checks on work already started               |
| Reviewing      | Review assignment or observed review workflow         |
| Shipping       | Authorized release/publish operation                  |
| Waiting on you | Explicit request for user input                       |
| Blocked        | Owning service error/dependency or declared blocker   |
| Done           | Explicit successful terminal outcome only             |

Observed server workflow facts take precedence over agent declarations.
Declarations fill gaps when the adapter cannot infer the stage.
Do not infer a blocker merely from silence.
Liveness and stage are independent: quiet planning is still Planning.
Root stage describes orchestration/aggregate work, never a random child's stage.
Worker stage describes its own assignment and task progress.
Phase 1 retains existing wire stage enum to avoid an unrelated migration.
Existing `waiting` displays Waiting on you.
Phase 2 adds missing stage contracts with adapter evidence and consumer tests.
Terminal failed/cancelled work shows its honest outcome rather than Done.

## Assignment titles

Display name is the assignment, then the Issue title.
It is never the model name, harness session label or agent type.
Reject placeholders such as Agent session, orchestrator and general-purpose.
Treat Explore/worker/default/subagent as types, not assignments.
Use a current semantic task if it is the only assignment evidence available.
Final fallback is `<harness> · <issue key>`.
Without an issue key, use `<harness> · Work`.
The server normalizes titles from the owning Issue for all adapters.
The presentation adapter protects older cached snapshots with the same fallback.
Model, harness, role and agent type remain secondary metadata.
Do not expose raw prompt text as an assignment.

## Model and harness identity

Resolve model identity independently from harness identity.
The harness payload's exact model id is authoritative; preserve it in storage.
Known canonical identity/catalog data is resolved by the owning server modules.
Phase 1 presentation fixes normalize the existing session identity projection.
Do not invent missing model ids or inherit the parent's model.
`claude-opus-5-5` displays Claude Opus 5.5.
Already humanized `Claude Opus 5 5` also displays Claude Opus 5.5.
GPT ids use OpenAI marks even when transported through another harness.
Claude Code with a GPT model remains Claude Code plus an OpenAI model mark.
Unknown ids display a conservatively prettified raw id.
Keep unknown provider namespaces so stealth ids remain distinguishable.
Infer known provider marks from explicit id namespace/family before fallback.
Unknown providers get a generic mark; never borrow a false provider identity.
Missing model is unknown, not a fabricated default model.
Phase 2 may cache models.dev/OpenRouter catalogs with bounded refresh and TTL.
Catalog outages must preserve raw-id rendering and cannot block Live.
No network lookup per card and no paid AI usage.

## Reasoning effort

Use a text chip, never signal-strength bars.
Known ordinal scale: none, minimal, low, medium, high, xhigh, max, ultra.
Ordinal indexes are 0 through 7; none is a real value, not missing data.
Unknown strings display a humanized label with no invented ordinal.
Unknown strings must not silently become low or high.
Missing effort omits the chip.
Accessible text names reasoning effort and its supplied level.
Do not change persisted provider spelling to match a label.

## Todo ownership and progress

Each list names its owning Execution with model mark and assignment.
The root's list contains only its own assigned RunTasks.
A child's list stays beneath that child, including after it finishes.
Native todo writes replace that Execution's tasks through the existing API.
Semantic task ids are retained by normalized title matching as today.
Do not create a second native checklist persistence layer.
Do not auto-complete pending tasks from telemetry or shutdown alone.

Use one shared TaskProgress/TaskBlocks treatment for root and workers.
Track is thin, continuous, neutral and rounded at its outer edges.
Completed work is solid status green.
Active work uses the same hue with a gentle opacity pulse.
Pending is neutral; trouble retains existing warning status semantics.
No diagonal stripes, barber poles or signal bars.
Under reduced motion, the active fill is static.
At 25+ tasks, use proportional continuous fills and bounded tick marks.
Do not create one tiny dot or DOM node for every task at large counts.
Use existing light/dark theme status tokens.
Progress exposes completed/total through native progressbar ARIA values.

## Delivery phases

Phase 1, this brief:

- Write this contract against the existing owners.
- Repair root-only projection and collapsed worker display.
- Reuse native bindings across prompts; suppress connection/chat starts.
- Reconcile stale and closed-Issue presences without schema changes.
- Fix assignment fallbacks, progress, effort and todo ownership.
- Extend identity, tree, lifecycle and idempotency regression coverage.
- Run the requested suites and both TypeScript projects.
- Record actual results and limitations in `codex-report.md`.

Phase 2, capture and recovery:

- Complete Claude TodoWrite/Task and SubagentStart/Stop contracts.
- Complete Codex update_plan and OpenCode todowrite adapters.
- Capture exact model ids, effective effort and task assignments from hooks.
- Reconcile missing start/stop events using exact native identity.
- Add server recovery for lost local binding and explicit Issue switches.
- Add authorized first-edit activation and expanded stage inference.
- Validate hooks against the separately maintained harness contract audit.

Phase 3, setup and instructions:

- One path: setup → verify → repair → continue.
- Verify credentials, project context, hooks and one observed task update.
- Repair only the failing integration and preserve working harness settings.
- Inherit parent session/Run through scoped env and worker briefs.
- Offer multi-harness MCP setup without requiring repeated manual editing.
- Explain limits progressively at the point they affect work.
- Replace contradictory prompt-start guidance with work-start guidance.
- Build source-anchored progressive docs rather than static prose mirrors.

Future: device identity, resumable cloud handoff and remote control.
Those do not expand the Phase 1 snapshot into an interactive control plane.
