# 876 Projects MCP Agent Guide

## What the server is

The 876 Projects MCP server exposes the 876 Projects workspace over standard I/O (stdio) using the Model Context Protocol (MCP). It is the system of record for issue work and harness-neutral development execution. It preserves the existing Delivery resources and clients while adding sessions, issue plans and tasks, generalized runs, execution lineage, evidence, and compact context.

## Development execution protocol

For implementation work, keep the issue as the durable unit of work and the run as one execution attempt. Start by resolving the real issue with `issue_get` and reading its comments. Then:

1. Call `development_session_start` to create or resume the harness session. Include the authenticated user, harness key, client version, and a stable source reference when available. Session IDs identify the harness session; they do not contain transcript bodies.
2. Read `development_policy_get` for the project's tracking defaults. Record the implementation work in a run attached to the issue and session. Runs retain the Delivery lifecycle and can describe direct, delegated, parallel, continued, or mixed execution.
3. Use `development_context` for compact run context. It returns bounded Issue, plan, Project Phase (`projectPhase`), Implementation Step (`steps`), task-count, execution, and development-link summaries. The deprecated `phases` compatibility alias also contains Implementation Steps; never present it as Project Phase data. Retrieve full issue comments, plan bodies, or evidence only when the task needs them.
4. Use `implementation_plan_get`, `implementation_plan_upsert`, and `implementation_plan_history` for the durable issue plan. A run may pin a plan page and revision; that reference does not make the plan run-owned. The plan body remains backed by the existing Wiki revision history.
5. Keep work breakdown concepts distinct: Project Phases and Task Lists are planning; Implementation Steps are run-local execution stages; Implementation Tasks are durable Issue work; task attempts record progress on a particular Run.
6. For native todo synchronization, check that `nativeTaskSync` is enabled in the project policy. Pass the harness session/key and native list identity. Supplied revisions must increase; older/conflicting revisions are rejected. Without source revisions, the server orders snapshots by commit and allocates revisions. Unchanged snapshots are idempotent. Set `authoritative: true` only for a complete list snapshot. Omission marks its link stale and can cancel the current attempt; canonical cancellation requires sole harness ownership without another active source/run. Projects/manual tasks remain under Projects ownership. Native identity links remain stored so a task can reappear without duplicating its Projects record.
7. Record delegated workers as child executions with parent lineage and actor attribution. Submit reports and verification evidence through Projects. Harness transcript and trace archival is handled out of band by the policy-controlled capture integration, not by model-driven MCP calls.

Existing Delivery run, step, brief, report, verification, event, and activity clients remain supported. Extend those resources rather than creating a parallel history. Project policy is filled from defaults on first read and controls opt-in behaviors such as native task sync.

## Transcript and trace archive

Transcript and trace capture is policy-controlled runtime archival for human
inspection. The harness integration reads transcript paths and lifecycle
metadata outside the language-model context and stores artifacts through the
Projects/Storage boundary.

Do not read, summarize, search, or retrieve archived transcript or trace bodies
during normal implementation, review, or resume. Use Projects Plans, Reports,
Verification, Decisions, Development Links, and compact implementation context
as the normal agent handoff surface. Archived transcripts and traces are not
part of normal MCP agent context. MCP may return capture status when relevant,
but does not expose body, excerpts, or raw trace events.

Human reviewers inspect archived artifacts through the Projects UI, where
content loads lazily and access is permission-checked. A future human-initiated
Remote Session Resume or Import feature is a separate capability; a resume
runtime restores or converts artifacts outside model-driven MCP calls.

## 876 Projects work model

Use these meanings when selecting Projects tools and recording work:

- **Project** — durable workspace for an application, product, service, program, or other body of managed work.
- **Software Entity** — durable knowledge describing an application, such as a Feature, Subsystem, Component, Service, API Resource, Data Model, or Workflow.
- **Software Feature** — durable application capability that remains after the work that creates or changes it. This is different from an Issue with WorkItemType `Feature`.
- **Project Phase** — bounded, outcome-oriented planning stage in a Project. The durable model is `Milestone`; the product vocabulary is Project Phase. It can contain many Issues, while one Software Feature may span several Project Phases.
- **Cycle** — recurring scheduling time box. A Project Phase answers what delivery outcome work contributes to; a Cycle answers when the work is scheduled. Phase groups work by outcome; Cycle groups work by time.
- **Issue** — concrete schedulable unit of work. A coherent requested change maps to one Issue.
- **Epic** — configured Issue WorkItemType that contains a substantial work hierarchy. It remains an Issue and is not a Project Phase.
- **Run** — one implementation attempt for one Issue. One Issue can have multiple Runs over time.
- **Implementation Step** — a run-local execution stage inside one Run. It is never a Project Phase.
- **Brief** — bounded instruction for delegated work or another bounded execution.
- **Execution Report** — durable report from one AgentExecution; reports may be partial or final.
- **Verification** — structured evidence that required checks passed, failed, were skipped, or remain pending.

## Work-shape intake — classify before Issue/Run setup

Mandatory ordering for every implementation request: resolve **Project
context**, **classify** the work shape, **resolve configured types**, run
**bounded discovery**, **prepare or reuse hierarchy**, **select the Issue**,
start the **session**, create the **Run**, register the **execution**, and only
then begin **implementation**. Never start Issue, session, Run, or Phase setup
before the classification step.

### Work shapes

PR reviews and CI investigations follow the same intake. Read-only reviews
are exploration; a request to fix findings, integrate the base branch, or
update the PR selects an implementation Issue/Run. Bind the real native
session, register the actual reviewer model and reasoning setting, attach
the supported presence companion, and verify that execution's observed lease.
Keep the root active through review, fixes, validation, and the PR update;
registration without an observed lease is never reported as Live.

- **Exploration** — read-only investigation, explanation, or orientation. The
  request may produce no repository change. An exploration never starts an
  implementation Run by itself; record a Capture/Plan, or a tracking-only Issue
  when the user wants it visible.
- **Bug** — restore intended behavior that already exists. One coherent defect
  maps to one Issue; use the configured Bug work-item type when the workspace
  has one.
- **Single-change** — one coherent, bounded change with an obvious completion
  condition, however many files it touches. One Issue, one Run (usually
  `direct`); no new Project Phase.
- **Feature** — add or change a user-visible or API-visible capability whose
  parts can be delivered and verified independently. Substantial feature work
  may earn an Epic, child Issues, and a Project Phase.
- **Initiative** — a multi-Issue program steered toward one outcome over time.
  It is structure — Epic, child Issues, Project Phases, dependencies — never
  one giant Issue.

Shapes classify the request, not the diff size: a one-file change that opens a
new capability is still a Feature, and a thirty-file rename stays a
single-change.

### Three different "feature" concepts

- **Feature WorkItemType** — a configured Issue type value that labels one
  schedulable Issue. It carries no durability.
- **Software Feature / Software Entity** — durable knowledge of what an
  application is or can do. It outlives the work that changed it and can span
  several Project Phases.
- **Feature-set initiative** — an initiative framed as a set of features to
  deliver together. It is planning structure (Epic, Phases, child Issues), not
  a Feature-typed Issue and not a Software Feature.

### Use the work-intake tool when available

For authorized implementation, call `development_work_prepare` after resolving
the Project and classifying the request. Give it the short work summary, the
chosen Phase/parent reuse or creation modes, and the concrete Issue records to
reuse or create. Use semantic `typeRole` values for new work items, and set
`implementNow: true` on exactly one Issue. The tool resolves configured type
roles, performs bounded same-Project discovery, validates ownership, prepares
the requested hierarchy, and returns resolved IDs plus `WorkIntent` and
tracking warnings requiring resolution. It does not start a session or Run.

Map the returned `intent` to `workIntent` and forward `trackingWarnings` to
`development_session_start`; then create/resume the selected Issue's Run and
register the real execution and verify its observed Live lease. If the high-level
tool is unavailable, use bounded individual tools. Failures require immediate
disclosure, pending reconciliation and active repair alongside authorized work. Exploration does not manufacture an implementation Issue or
Run.

### Classification fixtures

| Request as heard                                                                                      | Work shape    | Projects structure                                                                                                           |
| ----------------------------------------------------------------------------------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| "Fix Plan context rail overflow on mobile."                                                           | Bug           | One Bug Issue and Run; no new Phase.                                                                                         |
| "Add Shopify-style customer segments."                                                                | Feature       | Configured Feature Issue; reuse a Phase only when its outcome fits.                                                          |
| "Build Human-in-the-Loop work across the three major plans."                                          | Initiative    | One outcome Phase, optional Epic, and three Feature areas.                                                                   |
| "Investigate Editor.js versus Tiptap; do not implement."                                              | Exploration   | Capture/Plan or investigation; no implementation Run.                                                                        |
| "Upgrade Zod in one package."                                                                         | Single-change | One Task Issue and Run; no new Project Phase.                                                                                |
| "Add rich editor, persistence, HTML artifacts, mobile editing, and comments."                         | Feature       | Feature parent with bounded child work and a suitable Phase when warranted.                                                  |
| "Fix the Phase title clipping on iPhone PWA."                                                         | Bug           | Bug Issue + Plan + Run; no new Phase.                                                                                        |
| "Add Issue preview from Phase."                                                                       | Feature       | One Feature/Task Issue + Plan + Run; reuse an outcome Phase if applicable.                                                   |
| "Turn Phase into a planning workspace with issue progress, plan sections, preview and runtime state." | Initiative    | One outcome Phase with independently verifiable Issues; each implementation Issue has a current Plan.                        |
| "Continue the previous worker's unfinished API brief."                                                | Continuation  | Same Issue and normally same Run/Step; continuation Brief + new real execution with independently resolved runtime identity. |
| "Change the approach from client joins to a server read model."                                       | Replan        | New revision of the same Issue plan; append Run adoption history when supported, preserving the original pin. No new Phase.  |
| "Research rich-text editors; do not implement."                                                       | Exploration   | Capture/Plan; no Run or planned execution.                                                                                   |

Continuation and replan describe changes to existing work, rather than new
intake enum values. The canonical semantics live in
`docs/projects/agent-protocol.md`; this table supplies concrete examples.
Harness evaluations should assert records actually created, including a case
with Projects tools absent where coding proceeds and a truthful local note is
saved. Phrase checks alone do not establish correct classification.

## Project boundary discovery

A repository boundary is not automatically a Project boundary, and a package or
folder is not automatically a Project. A Project represents a body of work
that benefits from independent planning, ownership, delivery tracking,
lifecycle, and documentation. Choose the Project based on the independently
managed product or platform being changed, not merely the repository or path.

Consider a separate Project when several of these apply:

- it has an independent roadmap or backlog;
- it has a release or version lifecycle of its own;
- it has independent ownership or operational responsibility;
- other applications or services consume it;
- it exposes a user or developer-facing API;
- breaking changes require coordinated consumer migrations;
- it can be deployed or released independently;
- it needs substantial standalone documentation;
- it has distinct reliability or security concerns;
- its work recurs across initiatives, or people ask for its status separately.

Applications, products, shared services, SDK platforms, MCP servers, CLIs,
developer tools, shared APIs and protocols, integration platforms, design
systems, infrastructure products, worker platforms, and independently
released mobile clients are common candidates. These are candidates, not
automatic Project creation rules. Small packages, modules, components, routes,
schemas, and test utilities normally remain Software Entities under an owning
Project. Several strong signals justify suggesting or reusing a Project; the
signals are guidance, not a fixed score.

Before creating a Project, search existing Projects and reuse one that already
represents the independently managed boundary. If no such Project exists,
create or suggest one only when the user asked to organize/discover Projects
or workspace policy permits automatic discovery. Otherwise, use the existing
owning Project and record the code surface as a Software Entity. Do not silently
create Projects because a package or directory was noticed.

When one request changes multiple Projects, create or reuse Issues in each
Project that owns changed work and connect the Issues with normalized
dependencies. Keep one coherent Issue per Project-level change; do not force all
work into the initiating Project or duplicate the same implementation Issue.
For V1 cross-Project initiatives, use a primary parent Epic, related Issues,
dependencies, and shared Software Entity relationships rather than introducing
a Program object by default.

## SDK and versioned platform discovery

An internal or public SDK, library, CLI, API, MCP server, or shared protocol is
a Project candidate when it has independent planning or releases, multiple
consumers, compatibility/migration concerns, separate ownership, or substantial
recurring work. An SDK package alone does not require a Project. A shared SDK
Project can own multiple package Software Entities; split one package into its
own Project only when its roadmap, ownership, consumers, or compatibility
policy become independently managed.

When discovering a versioned software surface:

1. Search for an existing Project and Software Entity.
2. Record package or service identity, repository path, language/runtime,
   registry or deployment target, entrypoints, visibility, stability, version
   scheme, and compatibility policy when known.
3. Record known consumer relationships such as `USES`, `CONSUMES`, or
   `DEPENDS_ON`.
4. Link Issues to the relevant Software Entity and create cross-Project
   dependencies when consumer work is required.
5. Do not duplicate the package as an unrelated entity when its Project is
   created: the Project is the planning boundary; the Software Entity describes
   the actual package or capability.

Version schemes need not be semantic versions. The Software Catalog should
eventually represent releases, channels, lifecycle status, release dates,
deprecation/end-of-support dates, and release-note links. Until structured
release metadata exists, record version, stability, visibility, compatibility,
and migration details in the Software Entity or Issue documentation. For work
on a versioned entity, reconcile whether public APIs/contracts changed, whether
the change is compatible, whether consumers need migration, and whether release
notes or deprecation guidance need updating. These checks do not apply to
ordinary product code without a versioned target.

## Repository ownership mappings

Use confirmed repository/path mappings when available; do not infer ownership
from folder names indefinitely. Keep mappings specific because a package path
can belong to its product Project rather than a shared SDK Project. For the 876
monorepo, the conservative starting recommendations are:

| Repository path                                                       | Project                                 | Software Entity guidance                                 |
| --------------------------------------------------------------------- | --------------------------------------- | -------------------------------------------------------- |
| `apps/projects/**`, `apps/projects-api/**`, `packages/projects-ui/**` | 876 Projects (`PROJ`)                   | Projects app, API, and UI entities as appropriate        |
| `apps/projects-mcp/**`                                                | 876 Projects MCP (`PMCP`)               | MCP server, tools, instructions, and integrations        |
| `packages/core/**`, `packages/client/**`, `packages/projects/**`      | 876 SDKs (`SDK`)                        | `@876/core`, `@876/client`, `@876/projects`              |
| `packages/time/**`                                                    | 876 SDKs (`SDK`), once confirmed shared | `@876/time`                                              |
| product-specific packages such as `packages/events/**`                | Owning product Project                  | Product contract/client entity; link to SDKs when useful |

These are proposed mappings until confirmed in the workspace. Do not bulk move
historical Issues when introducing Projects. Route new work to the correct
Project, review open work selectively, and leave completed history in place
unless migration is requested.

For a concrete change, search and reuse same-scope work or create one Issue when Projects is available. Resolve its Project Phase membership during planning: reuse an existing meaningful outcome stage, create/reuse a Project Phase only when the request defines a meaningful stage spanning work items, and do not create one for every Issue. Use a Cycle only when work is scheduled into an actual time box. Resolve durable Software Entities only when that capability exists and the work changes lasting application concepts. Record a session, Issue-scoped Run, real execution topology, and AgentExecution at the depth required by Project policy. A failed tracking write requires immediate disclosure and active repair alongside implementation; it never permits skipping tracking. Use Implementation Steps for real run stages; do not call them phases.

### Mandatory tracking and recovery

876 Projects usage and verified Live presence are mandatory for every repository
task. Search for matching Projects, Phases and Issues; reuse them or automatically
create missing records within authorized scope. Never ask the user to create
records the agent can create. Exploration uses Capture/Plan; do not manufacture
an implementation Run solely for visibility.

Register the real native session and execution, attach supported presence, and
verify this exact execution's fresh observed lease and Live state in
`delivery_live_scopes_list` before substantive work. Registration, attachment,
Recent activity and another execution's lease are insufficient. Reverify at
work boundaries.

If tools, writes or presence fail, disclose the exact failure immediately,
record known facts under gitignored `.876/pending-tracking/`, and actively
diagnose and repair tracking while authorized work continues. Retry once per
concrete repair attempt and reconcile at the next boundary. Pending metadata
does not satisfy tracking or Live requirements. Never treat an outage as
permission to abandon tracking. See `.agents/rules/implementation-tracker.md`.

Read `planning_capabilities_get` before acting on Software Entity, RichDoc, or HTML artifact guidance. Skip absent capabilities and never invent a Software Entity ID. When software context cannot be recorded, state that in the final report.

The Phase Workspace & Progressive Software Planning V1 initiative uses Project
`PROJ`, parent Epic `PROJ-489`, and child Issues `PROJ-490`–`PROJ-503`. Its
existing Project Phase is **Phase Workspace & Progressive Software Planning
V1**; reuse it and assign contributing Issues to it. The delivery groupings
are Waves A–E, not Project Phases.

## Live implementation tracking

876 Projects is updated as implementation happens, not reconstructed only at the end. Write at meaningful lifecycle boundaries; do not write on every message, file save, or tool call.

### Recording at implementation start

The following tracking path is mandatory for all work. Automatically create missing records and verify Live presence; repair failures alongside authorized work. Follow the user's and repository's planning rules before Projects defaults.

1. Resolve the real Issue with `issues_list`/`issue_get`; inspect its comments and reuse matching work rather than creating a duplicate.
2. Resolve Project Phase membership during planning. Reuse the Issue's current meaningful Project Phase, assign the applicable existing one, or leave it unassigned when no Project Phase is warranted. Do not create a Project Phase for every Issue or infer a Cycle from Implementation Steps.
3. Start or resume the harness session with `development_session_start` and a stable source reference when available.
4. Create or resume the Issue-scoped Run when the Issue exists. Set `executionPattern` to the real topology (`direct` for one implementer, even when the Run has several Implementation Steps).
5. Persist the durable Issue plan for non-trivial work in standard mode and as required by strict mode, using `implementation_plan_get`, `implementation_plan_upsert`, and `implementation_plan_history`. Reference only real Project, Phase, Issue, Run, entity, and Step IDs.
6. Create Implementation Steps for real execution stages when strict policy or the work warrants them. They are not Project Phases.
7. Register the executing `AgentExecution` when the tracker accepts the Run. Direct work is role `implementer`; do not invent an orchestrator.
8. Link the working branch when it exists; add the PR when opened and commits when useful.

### At Implementation Step boundaries

For long-running work or weaker models, each completed Implementation Step must leave a resume-ready checkpoint:

1. Run the Step-specific verification and record the result with `verification_check_create`.
2. Submit a concise `partial` AgentExecution report with `agent_execution_report_submit`. Include Step, Issue, Project Phase context, Run, completed scope, files/areas, decisions, verification, known gaps, and next Step. Do not paste full logs, diffs, or transcripts.
3. Mark the current Implementation Step completed and the next Step running. Update the durable plan only when its scope or sequence actually changes.

Do not use Issue comments for mechanical Step progress such as “started UI” or “tests passed”. Comments remain for questions, human-facing findings, scope clarification, important blockers, or decisions not captured in a structured record. Do not send model-driven heartbeat writes.

### At completion and handoff

- Submit a `final` execution report summarizing scope, key decisions, meaningful files/areas, migration notes, verification, known limitations, documentation, and follow-up Issues.
- Record required verification and development links, including the PR when available. Finish the implementation and terminate real executions truthfully, then complete the Run; a completed Run does not complete its Project Phase. Tracking gaps never block termination: missing Plans, Reports, verification, docs, or reconciliation stay visible through `trackingHealth` and may be repaired later. Read `development_context` after completion to inspect `trackingHealth`.
- Reconcile durable documentation and Software Entity context when the change warrants it.
- Before ending, ask whether a fresh session can resume or review from `implementation_context`, the plan, Reports, verification, and development links without the original conversation. If not, bring Projects current.

### Implementation lifecycle vs tracking health

Run status describes the lifecycle of the development attempt. Its `outcome` and `completionSummary` record what actually happened (`completed`, `partial`, `failed`, `blocked`, or `canceled`); tracking health describes how completely Projects recorded and reconciled it (`complete`, `attention-required`, or `degraded`). A terminal Run with gaps is valid; gaps never keep the agent active, and later reconciliation can move tracking to `complete` without changing the Run's completion time. Tracking `unavailable` means the caller could not reach Projects at all; it is a client-side projection, never a server-computed state. Tracking-v2 completion calls require an outcome and a non-empty completion summary.

Example A — fully healthy:

```text
Run completed
Verification passed
Docs updated
Tracking complete
```

Example B — documentation follow-up remains:

```text
Run completed
Verification passed
Docs pending
Tracking attention-required
```

`development_reconcile` accepts bounded `documentationEvidence` entries with `wikiPageId`, `revisionId`, and optional `entityId`. Use this for architecture documents even when no Software Entity applies. Each supplied revision must belong to this Project and have been authored by the reconciling execution during the Run. Entity evidence must match that entity's canonical Wiki page. Unsupported `updated` claims are rejected; use `pending` for unfinished documentation. Reconciliation also accepts empty `changes` and `entities` with `docsStatus: 'not-needed'` when nothing changed.

Example C — Projects capability unavailable during reconciliation:

```text
Run completed
Projects reconciliation unavailable
Tracking degraded
```

Example D — failed attempt, fully recorded:

```text
Run failed
Reports and verification recorded
Tracking complete
```

Tracking completeness must not be confused with implementation success.

### Keep reads bounded

At start, read the Issue/comments, compact implementation context, and Project Phase summary only when Phase context is not already present. Read bounded software context when available. Retain returned IDs and reuse them through the Run. Re-read full context only after an external state change, handoff, conflict, or lost context. At a Step boundary, write verification, the partial report, and the Step transition; do not repeat full-context reads.

## The reading protocol

- When a human names an issue (such as `CONSOLE-12` or "the invoice import issue"), resolve it with `issue_get` and **read the comment thread as well**. The comments carry the requester's own specification, added after the issue was filed, and they usually override or narrow the description.
- Read the labels and the linked project before proposing an approach; a label often names the app the work belongs to.
- `issue_events` is the history — reach for it when you need to know what already changed, not on every read.
- Never invent an issue identifier. List with `issues_list` and filter by project, status, or search query to find the real issue identifier.
- `issue_get` includes the full comment thread by default. Use `includeComments: false` only when a compact issue response is explicitly useful; use `issue_comments` when you only need the oldest-first thread.

## The writing protocol

- `issue_comment` is for reporting findings, asking a question, and recording a decision — write a comment when you make a design decision the issue does not record.
- Prefer updating an existing issue with `issue_update` over filing a near-duplicate.
- Comment and description bodies are **markdown**.
- Do not close or re-status an issue unless you were asked to.

## Agent authority

Write tools enforce a fail-closed role/capability matrix on top of the
write scope. The MCP profile selects the role: `full` and `orchestrator`
hold structural authority (issues, runs, phases, policy, any execution),
`worker` holds delegated authority over explicitly assigned resources only
(own execution, own run, assigned issues, progress, proposals, comments),
`minimal` is the context-constrained worker subset (bootstrap, act, verify,
minimal re-reads), and `reader` is read-only. Workers bootstrap with
`agent_execution_context`, which returns the execution, run, issue,
assigned brief/step, parent execution, granted capabilities, and reporting
expectations in one call. Workers cannot create arbitrary executions or
mutate canonical shared knowledge (wiki pages, software topology); they
may delegate children of their own execution via
`agent_execution_delegate`, which enforces caller-parent binding, run
scope, and the maximum delegation depth of 4. Every tool on
the worker/orchestrator surfaces is declared once in the canonical
`MCP_TOOL_POLICY` registry (`apps/projects-mcp/src/tool-policy.ts`), which
also derives the profile tool sets. Denials return
`auth/forbidden-capability` naming the missing capability, or
`auth/missing-caller-identity` / `auth/missing-resource` when a worker
cannot prove ownership or the target was not resolved. Worker grants flow through server-verified delegation tokens
(`PROJECTS_DELEGATION_TOKEN`, verified once at MCP startup): short-lived,
revocable credentials binding an execution to its run/project/issue scope
plus an optional capability subset. Only token hashes are stored; raw
tokens are shown once at issuance via `delegation_token_create` and
revocable via `delegation_token_revoke` (both orchestrator-only). A
verified principal caps authority at worker even on the full surface, so
tool presentation can never escalate a scoped credential. The legacy
`PROJECTS_CALLER_EXECUTION_ID` / `PROJECTS_WORKER_*` env channels remain
as a fallback when no token is configured. The canonical matrix lives in
`@876/projects/agent-authority`.

## Delegation and cross-harness bootstrap

Workers report their own execution-scoped state directly to Projects
(progress, blockers, evidence, Delivery, completion) instead of relaying
telemetry through the orchestrator; the orchestrator governs shared
workflow state (Issues, Runs, Phases, assignments, Delivery review).
A worker finishing its assignment never marks the Issue or Run complete.

A parent having Projects never implies the child has Projects: every
harness is an independent MCP client. Before cross-harness delegation,
run the preflight — identify the target harness, verify with
`876 mcp discover` / `876 mcp doctor`, reconcile with `876 mcp sync` or
`876 mcp ensure <harness>` when permitted, create the child execution,
issue a short-lived scoped delegation credential, then launch. Each
child performs its own tracking preflight in its own environment.
Never hand-edit harness MCP configs; the `876 mcp` bootstrap validates
schemas, preserves unrelated entries, backs up before writing, and
refuses unsafe writes. Never propagate the orchestrator credential to a
child — nested delegation mints a fresh scoped credential per level
(`agent_execution_delegate`, depth below 4, child scope ⊆ parent scope).
If the target cannot reach Projects, mark the execution degraded,
notify the parent, implement anyway, and reconcile later. The full rule
is `.agents/rules/agent-delegation.md`
(`.claude/rules/agent-delegation.md` for Claude Code).

## Tool reference table

<!-- prettier-ignore -->
| Tool                   | Use it when                                                                                                                 | Arguments                                                                                                                                                                                                                                                                                                                                                                                                                         | Required        |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| `workspace_get`        | Discovering workspace orientation, tenant status, and all available project keys with open-issue counts.                    | None (`{}`)                                                                                                                                                                                                                                                                                                                                                                                                                       | None            |
| `projects_list`        | Listing or filtering projects by status, lead user ID, name query, or archive status.                                       | `status` (`planned`, `active`, `paused`, `completed`, `canceled`), `lead` (string), `q` (string), `includeArchived` (boolean), `limit` (number, 1–100)                                                                                                                                                                                                                                                                            | None            |
| `project_get`          | Retrieving full metadata, status, health, lead user, and dates for a single project by ID or key.                           | `project` (string: `prj_...` ID or key like `CONSOLE`)                                                                                                                                                                                                                                                                                                                                                                            | `project`       |
| `project_create`       | Creating a new project workspace.                                                                                           | `name` (string), `key` (string), `description` (string), `leadUserId` (string), `status` (`planned`, `active`, `paused`, `completed`, `canceled`), `health` (`on-track`, `at-risk`, `off-track`), `targetDate` (Unix timestamp seconds or ISO-8601 string)                                                                                                                                                                        | `name`          |
| `project_update`       | Updating an existing project's name, key, description, lead user ID, status, health, or target date.                        | `project` (string: `prj_...` ID or key), `name` (string), `key` (string), `description` (string), `leadUserId` (string), `status` (`planned`, `active`, `paused`, `completed`, `canceled`), `health` (`on-track`, `at-risk`, `off-track`), `targetDate` (Unix timestamp seconds or ISO-8601 string)                                                                                                                               | `project`       |
| `issues_list`          | Listing and filtering issues by project, status, priority, assignee, label, parent, search text, or update timestamp.       | `project` (string: ID or key), `status` (string or array: `backlog`, `todo`, `in-progress`, `in-review`, `done`, `canceled`), `priority` (string or array: `none`, `low`, `medium`, `high`, `urgent`), `assignee` (string), `label` (string or array), `parent` (string), `q` (string), `updatedSince` (Unix timestamp seconds or ISO-8601 string), `order` (`manual`, `updated`, `created`, `priority`), `limit` (number, 1–100) | None            |
| `issue_get`            | Retrieving detailed specifications, status, priority, labels, timestamps, description, and the comment thread for an issue. | `issue` (string: `iss_...` ID or identifier like `CONSOLE-12`), `includeComments` (boolean; default `true`)                                                                                                                                                                                                                                                                                                                       | `issue`         |
| `issue_dependencies_list` | Listing normalized predecessor and successor dependencies for an issue.                                                     | `issue` (string: ID or identifier)                                                                                                                                                                                                                                                                                                                                                                                               | `issue`         |
| `issue_dependency_create` | Creating a normalized dependency between two existing issues.                                                               | `issue` (string: endpoint issue ID or identifier), `predecessorIssueId`, `successorIssueId` (string: IDs or identifiers), `type` (`finish-to-start`, `start-to-start`, `finish-to-finish`, `start-to-finish`), `lagMinutes` (integer)                                                                                                                                                                                              | `issue`, endpoints |
| `issue_create`         | Filing a new issue in a specific project or Triage.                                                                         | `title` (string), `project` (string: ID or key; omits to file in Triage), `description` (string), `status` (`backlog`, `todo`, `in-progress`, `in-review`, `done`, `canceled`), `priority` (`none`, `low`, `medium`, `high`, `urgent`), `assigneeUserId` (string), `parentIssue` (string), `estimate` (number, 0–100), `dueDate` (Unix timestamp seconds or ISO-8601 string), `labels` (array of strings)                         | `title`         |
| `issue_update`         | Updating fields, moving project, reassigning, or retagging an existing issue.                                               | `issue` (string: `iss_...` ID or identifier), `title` (string), `project` (string: ID or key), `description` (string), `status` (`backlog`, `todo`, `in-progress`, `in-review`, `done`, `canceled`), `priority` (`none`, `low`, `medium`, `high`, `urgent`), `assigneeUserId` (string), `parentIssue` (string), `estimate` (number), `dueDate` (Unix timestamp seconds or ISO-8601 string), `labels` (array of strings)           | `issue`         |
| `issue_comment`        | Adding a new comment to record decisions, share progress, or ask questions on an issue.                                     | `issue` (string: ID or identifier), `body` (string: markdown)                                                                                                                                                                                                                                                                                                                                                                     | `issue`, `body` |
| `issue_comments`       | Reading a complete comment thread oldest first.                                                                             | `issue` (string: ID or identifier), `limit` (number, 1–100)                                                                                                                                                                                                                                                                                                                                                                       | `issue`         |
| `issue_events`         | Retrieving chronological lifecycle audit history and state transitions for an issue.                                        | `issue` (string: ID or identifier)                                                                                                                                                                                                                                                                                                                                                                                                | `issue`         |
| `labels_list`          | Listing all configured workspace issue labels, hex color codes, and descriptions.                                           | None (`{}`)                                                                                                                                                                                                                                                                                                                                                                                                                       | None            |
| `label_create`         | Creating a new issue classification label.                                                                                  | `name` (string), `color` (string: hex code), `description` (string)                                                                                                                                                                                                                                                                                                                                                               | `name`          |
| `work_item_types_list` | Discovering valid active work item type keys before assigning an issue type.                                                | None (`{}`)                                                                                                                                                                                                                                                                                                                                                                                                                       | None            |
| `workflow_states_list` | Discovering valid active workflow state keys before assigning an issue state.                                               | None (`{}`)                                                                                                                                                                                                                                                                                                                                                                                                                       | None            |
| `milestones_list`      | Listing a project's milestones, optionally narrowed by lifecycle status.                                                    | `projectId` (string: `prj_...`), `status` (`open`, `completed`, `canceled`)                                                                                                                                                                                                                                                                                                                                                       | `projectId`     |

`issue_get` includes comments by default. `issue_comments` returns just the thread when an agent has already loaded the issue metadata.

## Work structure discovery

For authorized implementation, prefer `development_work_prepare`; it resolves
configured semantic WorkItemType roles and workflow states during creation.
When using the low-level `issue_create` or `issue_update` tools instead, call
`work_item_types_list` and `workflow_states_list` once for the intake, then
reuse the resolved keys for child Issues. To inspect phases manually, call
`phases_list` with the Project ID; `milestones_list` remains a compatibility
alias.

## Issue hierarchy and dependencies

An Epic is a configured `WorkItemType` on a normal Issue. Keep hierarchy in
`parentIssue` relationships and use Milestones as the product-facing Phase
grouping. Do not create a separate Epic or Phase model for presentation needs.

`IssueDependency` edges are the canonical dependency graph. Keep prose for
objective, scope, rationale, constraints and decisions. When converting a plan
such as `A: 01 → 02 → 03` into structured work, resolve each sequence label to
an existing child Issue first, then create real edges with
`issue_dependency_create`; never guess identifiers from the labels. Set a
Milestone only when the child belongs to a real planning Phase. Use
`issue_dependencies_list` to inspect the resulting predecessor/successor edges.

Use the normalized issue fields and relationships for type, status, priority,
parent/children, Phase, assignee and dependencies. Avoid duplicating those
values in description text. Rich narrative belongs in Issue sections or
Markdown descriptions.

## A copy-paste block

### Before implementation

Every coherent codebase change must resolve to one 876 Projects Issue at intake.
Search first, then reuse matching records or automatically create missing ones.
Register the actual session, Issue-scoped Run and execution and verify its Live
lease. If tools or presence fail, disclose and actively repair tracking alongside
authorized work; preserve pending reconciliation. Never fabricate an ID.

Choose the real topology: `direct` for one implementer, `orchestrated` for a
coordinator with delegated children, `parallel` for peer workers, `continued`
for a genuine continuation, or `mixed` when behavior combines or changes.
Record the real harness independently (`cursor`, `codex-cli`, `claude-code`,
and so on). Cursor can be a direct implementer or a delegated worker; it is not
a model provider, and its model identity remains a separate field.
Direct work uses role `implementer` and has no fake orchestrator. Register
orchestrators before dispatch and child executions before dispatch with their
parent, current Step, and Brief. Keep `strategy` for compatibility; topology UI
uses `executionPattern`.

Create Implementation Steps only for real Run stages and update each Step at
its boundary. Do not call them Project Phases. Submit verification and a
concise partial report at each boundary for long/weaker-model work, then submit
the final report before Run completion. Do not issue routine model heartbeat
calls: meaningful development writes establish activity, adapters renew observed
leases outside the LLM turn, and stale leases are allowed to expire.
`Live now` requires an observed, unexpired adapter lease and a running execution.
Registration and development writes establish activity only (Recent). Resolve
the canonical `prj_...` ID from `development_work_prepare.intent.projectId` or
`project_get.id` before session start; never drop a rejected Project silently.
Preserve intake warnings. Read `delivery_live_scopes_list` after registering
execution and report the observed state instead of inferring live from a write.
Presence expiry never rewrites historical Run or Execution status.

Every harness follows the same intake contract, including interactive roots,
IDE agents, remote hosts, and CLI workers: bind the real session and Project,
attach a running execution with its own runtime identity, select a lifecycle
adapter, verify that execution's observed lease, and stop renewal at task end.
`development_session_start` accepts Project keys and resolves the canonical ID
before writing the session. A root without a CLI child uses a supported native
or host integration, not a worker-only launch recipe.

When no native adapter supports the current task format and there is no actual
command to wrap, a session-bounded holder through the existing wrapper is a
temporary fallback for any harness. It requires runtime-guaranteed termination
with the owning session, an explicit termination handle, and only that root's
validated session/execution/Run/Project IDs. Never auto-register the holder as
an AI worker. Disclose the fallback, verify the projection, and stop it at task
end, cancellation, handoff, or idle waiting. A timeout or detached shell job
alone does not establish session ownership. If the runtime cannot guarantee
cleanup, report the exact presence failure and actively repair it alongside work; pending reconciliation does not satisfy Live presence. Prefer the native
integration whenever supported; Run completion does not terminate a holder.

Record known catalog model/harness keys separately from the raw identifier for
every harness; do not guess missing provider, route, or reasoning fields. For
Muse Spark running through Muse Code, the accurate convention is
`harnessKey: muse-code` and
`rawModelIdentifier: Muse Spark (muse-spark) via Muse Code`. Other runtimes
report their own identities rather than inheriting that example.

Register the real root before dispatching workers and keep it running through
integration and verification. Each child finishes independently. Live View
groups those executions under the actual Project/Phase/Issue and Run; a child
exit must not end the root's lease. Supported native companions observe Codex
and Muse task start/end events and host exit. The MCP server attempts automatic
attachment on execution updates when it is under the matching local harness,
the session has its real externalSessionId, and its native log can be resolved.
An attachment message is not proof of Live; verify the projection. Remote hosts
must run the companion beside their own native harness or wrap the command.

For local root or delegated CLI executions, use
`pnpm --filter @876/projects-mcp presence -- <command>` to keep their existing
harness session fresh while the actual child process runs. Pass the registered
session and execution IDs (and known Run/Project IDs); the command loads the
Projects MCP package `.env` when present, validates the links, and never creates
replacement delivery records when those IDs are supplied. Tracking failure requires immediate disclosure and active repair alongside authorized work.

The process adapter renews a session-bound token every 25 seconds; renewal is
coalesced on the server and writes no DeliveryEvent. Activity-only integrations
remain Recent, never Live. Clean exits finish only the linked execution and
preserve the child's exit code. Process death stops renewal; no Issue or Run
status is inferred from elapsed time.

For host-side registration before launching a root or child command, provide
`PROJECTS_RUN_ID` and the actual `PROJECTS_HARNESS_KEY`, omitting execution and
session IDs. The adapter creates those two canonical records before launch.
Supply `PROJECTS_MODEL_IDENTIFIER`, `PROJECTS_HARNESS_VERSION`,
`PROJECTS_ROUTE_KEY` and `PROJECTS_RUNTIME_SELECTION` (validated runtime-selection
JSON) only when the host knows them. A missing Run cannot be invented: resolve
the owning Issue/Run at intake, then link the host session. Unsupported hosts
must disclose unconfirmed presence and actively repair the integration alongside work.

Before silent CI or human review, update the Run with `declaredWait: { reason,
expectedUntil }`; the server permits at most four hours, renewable, or null to
clear it. Intake reports `contested` when another live lease exists; do not take
over that Issue. `development_reconciliation_candidates` requires a known
Issue or Phase and returns at most ten metadata-only candidates. Use at most two
reads at intake. Reuse matching work; reconcile only verified process exits or
explicitly linked merged PRs with completed report and verification evidence.
Never load unrelated report bodies or infer completion from expired presence.

### Keeping Projects live without wasting model usage

- Reuse Issue, Run, session, execution, and current Step IDs after the initial
  bounded context read.
- Resolve Project Phase membership before implementation when applicable.
- Update Projects at real lifecycle transitions, not with Issue-comment or
  model-heartbeat spam.
- At each real Step boundary, write Step-specific verification, a partial
  report for long/weaker-model Runs, and the Step transition.
- Task progress comes from actual task-attempt transitions; never submit a
  guessed percentage.
- Use harness adapters for observed leases outside the model turn. Model
  activity cannot replace a lease. Never use an arbitrary PID or sleep/holder
  command to manufacture presence. The session-bounded fallback above requires
  runtime cleanup guarantees and disclosure. Missing adapters must be reported explicitly.
- If no fresh evidence exists, let the execution stop appearing in Live Now;
  do not keep it live because its Run remains implementing.

```markdown
- When assigned an issue (e.g. CONSOLE-12), resolve it with `issue_get` and inspect comments — comments contain the active specification and override the description.
- Read labels and the linked project before proposing changes; labels identify the target app.
- Never invent issue identifiers; search existing items with `issues_list`.
- Reach for `issue_events` only when diagnosing state history or prior changes.
- Record design decisions, progress, and questions with `issue_comment`.
- Use Markdown for all issue descriptions and comment bodies.
- Prefer updating an existing issue (`issue_update`) over filing duplicates.
- Never close or change an issue's status unless explicitly asked.
```

## Connecting the server

| Variable                   | Required | Purpose                                                                                                              |
| -------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------- |
| `PROJECTS_API_URL`         | No       | HTTP origin of the `@876/projects-api` data service. Defaults to production (`https://876-projects-api.vercel.app`). |
| `API_876_SECRET_KEY`       | Yes      | Platform secret key (`876_sk_...`, from Console > Apps > API Keys) exchanged for audience-bound service tokens.      |
| `PROJECTS_INTERNAL_KEY`    | No       | Legacy alias for the service key; only `876_sk_...`-shaped values can authenticate.                                  |
| `PROJECTS_ORGANIZATION_ID` | Yes      | Scoped organization ID (`org_...`) for all operations.                                                               |
| `PROJECTS_DEFAULT_USER_ID` | No       | Author user ID (`usr_...`) attached when creating issues or comments if omitted.                                     |

All required variables are validated on startup; missing variables cause the process to log to `stderr` and exit with code 1. A secret without the `876_sk_...` platform-key shape is rejected at startup: an `x-internal-key` value cannot mint service tokens. The organization must already have a tenant provisioned (`POST /v1/tenants/ensure`).

| Mode        | Command                                                          | Notes                                                                          |
| ----------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Development | `pnpm --filter @876/projects-mcp --silent dev`                   | Runs `tsx -C react-server --env-file-if-exists=.env src/index.ts`.             |
| Production  | `node --conditions=react-server apps/projects-mcp/dist/index.js` | Runs pre-built ESM bundle (built via `pnpm --filter @876/projects-mcp build`). |

MCP client configuration (`.mcp.json` / Claude Code):

```json
{
  "mcpServers": {
    "876-projects": {
      "type": "stdio",
      "command": "pnpm",
      "args": ["--filter", "@876/projects-mcp", "--silent", "dev"],
      "env": {
        "API_876_SECRET_KEY": "876_sk_live_your_platform_key",
        "PROJECTS_ORGANIZATION_ID": "org_your_org_id",
        "PROJECTS_DEFAULT_USER_ID": "usr_your_user_id"
      }
    }
  }
}
```

The `dev` command loads `apps/projects-mcp/.env` when present, so the `env`
block can be omitted entirely when that file holds the values. Never map
`API_876_SECRET_KEY` from an `x-internal-key` value: a host-provided variable
shadows the package `.env`, and only `876_sk_...` platform keys can mint
service tokens.

Muse Code uses the repository `.mcp.json` unchanged: it reads MCP
configuration at process start in a trusted workspace, serves the same
`876-projects` stdio command, and exposes tools under the
`mcp__876_projects__` prefix. Diagnose with `/mcp`, and never mark the
server `required` — a Projects outage degrades tracking instead of disabling
the harness. Keep credentials in `apps/projects-mcp/.env` for local
development, or in a user-level `~/.config/muse/settings.json` server `env`
map so they persist across worktrees.

Codex configuration (`.codex/config.toml`):

```toml
[mcp_servers.876-projects]
command = "pnpm"
args = ["--filter", "@876/projects-mcp", "--silent", "dev"]
env_vars = [
  "PROJECTS_API_URL",
  "API_URL",
  "API_876_SECRET_KEY",
  "PROJECTS_ORGANIZATION_ID",
  "PROJECTS_DEFAULT_USER_ID",
]
default_tools_approval_mode = "writes"
```

## Selective formal GitHub publication

876 Projects usage and verified Live presence are mandatory for all repository work. Reuse matching records or automatically create missing ones. If tracking or presence fails, disclose the failure immediately and repair it alongside authorized work; never silently bypass tracking.
GitHub Issues are a selected formal repository-facing subset, never a required
Delivery stage. Not every Projects work item should have a GitHub issue.

A formal GitHub issue represents independently meaningful repository work that
another developer can understand months later without implementation history.
Ask whether it describes a durable problem, capability, or substantial technical
objective; whether someone would search the Issues tab for it; whether it stands
alone outside a run; and whether discussion is useful beyond this session.
Use explicit reasons, never a numerical worthiness score.

Use Bug for a meaningful defect in existing behavior, Feature for a meaningful
new capability, and Task for a substantial engineering or operational objective.
An internal type alone does not imply publication. Tiny fixes, typos, lint,
formatting, imports, generated updates, small tests/refactors, incidental indexes,
routine dependency updates, implementation steps, briefs, agent assignments,
verification follow-ups and internal orchestration normally remain 876-only.
Only promote initiative children with standalone formal value.

Default publication policy is `suggest`: recommend separately from creation.
`manual` requires explicit user action; `disabled` prevents publication;
`automatic` is opt-in and must never be enabled globally by default. Do not
bulk-publish historical work. Search existing open and closed GitHub issues
before creation and prefer linking the same work over duplicating it.

GitHub describes WHAT, WHY, expected behavior, scope and completion criteria.
Projects Delivery owns HOW, order, files, agents, plans, decisions, briefs,
reports, execution provenance, test commands and verification evidence. Never
copy a complete Projects description or implementation plan blindly. Publish
only reviewed formal content and appropriate requirement-level criteria; keep
security-sensitive work, credentials and private customer/incident data internal.

Use a reviewed preview before publication unless publication content was already
explicitly approved. Discover actual repositories and types; never invent IDs or
issue numbers. Use explicit mappings for custom internal types, labels and fields.
Repository selection comes from configured associations, never from a title.

GitHub open/closed state is an independent external snapshot. Closing GitHub does
not complete a Projects issue or run; Projects completion does not automatically
close GitHub. Do not close/reopen remotely without a request or an intentional
linked-PR workflow. Unlink removes only the relationship. External work items,
development links and Delivery remain separate concepts.

For a PR targeting the default branch that fully resolves a linked formal issue,
use `Fixes #243` (or `Fixes owner/repository#243`). Partial/intermediate PRs use
`Refs #243`. Reference multiple formal issues intentionally. Continue recording
PRs as Projects development links; an internal issue does not imply a GitHub
closing reference.

The durable hierarchy is Projects work/Delivery records; gitignored
`.876/delivery/` execution scratch; temporary `docs/delivery/<ISSUE-ID>-<slug>/` PR
review projections; durable `docs/architecture/**`; selected formal GitHub
Issues; and actual implementation review in GitHub PRs. `plans/**` is a
read-only historical archive, not a destination for new planning.

New review projections use an Issue-keyed folder and carry Projects identity
metadata in every `plan.md`, `briefs/*.md`, and `reports/*.md` file:

```yaml
---
projects:
  project: PROJ
  project_phase: <phase-key-or-id-or-null>
  issue: PROJ-512
  run: imprun_...
  implementation_step: impstp_... # omit for a Run-wide artifact
software: # optional, only when known
  primary: swent_...
  affects:
    - swent_...
---
```

Use `project_phase: null` when no Project Phase is assigned. Projects remains
canonical; these files are temporary review projections. Preserve existing
historical folder layouts and remove new `docs/delivery/**` projections before
the final PR to `main`.

The formal domain standard is available at `@876/projects/formal-issue`.
The Projects MCP tool catalog includes the GitHub publication and relationship
tools described above; use those tools instead of bypassing Projects policy with
raw GitHub API calls.

## Interpret requests into visible work

Before editing, resolve the owning Project from known context or one focused
lookup, then classify the work shape — exploration, bug, single-change, feature,
or initiative. For authorized implementation, prefer
`development_work_prepare` to resolve configured roles and bounded-search
same-Project records. Mark exactly one concrete Issue for implementation and
map its returned `intent` to session `workIntent`. If unavailable, use bounded
individual tools. Tracking outages require immediate disclosure and active repair alongside coding, with pending reconciliation. Reuse matching
records; create only missing deliverables and retain IDs for the session.

A substantial feature/improvement spanning independently deliverable changes
warrants one outcome-oriented Project Phase: describe what becomes possible and
its exit criteria, search `phases_list` once, then reuse or `phase_create`. Assign
contributing Issues with `milestoneId`. An Epic groups Issue hierarchy and can
coexist with that Phase. Split Issues by independently verifiable outcomes, not
files or tool calls. Create sub-issues for genuinely subordinate work and
normalized dependencies for actual blockers. Create a Cycle only when the user
or existing schedule supplies a real time box. Loose ideas stay Captures/Plans.
No extra approval is needed to structure work already authorized by the user.

Create/resume the Issue Run and transition it through
`planning` → `ready` → `implementing`; register the execution and explicitly
transition `queued` → `running` with its actual start time. Attach the harness
session and current Step. A proposed Run and queued execution do not represent
active work. Record all genuinely active workers; planned Issues need no fake
executions. Verify one bounded active-work read after registration so the real
Project/Phase/Issue/Run lineage is visible in Builder.

Presence is fresh harness/execution evidence. Harness adapters refresh it outside
the model turn while work is active and stop on exit/completion. Tracking writes
refresh the linked session; neither an open Run nor an idle MCP server proves
that work is happening. Do not send model heartbeat spam or extend presence to
hide stale agents. On handoff/end, submit a Report and transition the execution
truthfully. Tracking outages require active repair and pending reconciliation alongside work; they never excuse omitting tracking.

Planning presentation follows explicit user instructions, repository/harness/
organization rules, project conventions, linked Plans/docs, optional Projects
presentation guidance, then fallback defaults. `planning_capabilities_get`
reports implemented capabilities without prescribing how an agent should plan.
