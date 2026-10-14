876 Projects MCP Guidance, Rules & Skills Restructure — Consolidated V2 Implementation Plan
Status: Consolidated implementation specification after V2 review  
Local date: 2026-10-13  
V1 source: 876 Projects MCP Guidance, Rules & Skills Restructure — Detailed Implementation Plan, dated 2026-10-14 in the source artifact  
Applies to: 876 Projects, `@876/projects-mcp`, `@876/agent-runtime`, Projects API, 876 Console  
Primary objective: Replace the current monolithic local Projects rule model with a layered, measurable, progressively disclosed guidance architecture while preserving the mandatory Projects tracking and verified Live-presence contract and preparing for future organization/team/project/repository/user guidance synchronization.
---
0. Authority and consolidation rules
This document supersedes the V1 implementation plan for implementation decisions.
The consolidation rules are:
V2 decisions are authoritative wherever V1 and V2 differ.
V1 content not explicitly changed by V2 remains part of this implementation.
The implementation must preserve all current 876 Projects behavioral invariants documented below unless this document explicitly replaces them.
Detailed V1 material is retained in the archival appendix at the end of this file so no architectural or behavioral detail is lost during V2 review.
The archival V1 appendix is for traceability only. If an archived statement conflicts with the consolidated plan above it, the consolidated V2 section wins.
Numeric budgets and timeouts in this plan are starting points. Capture baseline data before finalizing them.
Guidance must never become a substitute for deterministic tool correctness, authorization, runtime observation, or server-side compliance state.
---
1. Final verdict
The core V1 direction is approved and should proceed:
```text
tiny mandatory local contract
+
tiny bundled MCP server contract
+
server-hosted versioned detailed guidance
+
progressive disclosure based on actual work shape
+
tool/schema correctness before documentation
+
Console administration
+
future-ready scope model
```
V2 changes how that architecture is made safe and practical.
The main corrections are:
Guidance is not compliance.
A guide can explain a rule, but the server and runtime must expose objective compliance state wherever facts are observable.
The first release is deliberately smaller.
V1 does not need multi-scope bindings, conflict resolution, Storage-backed skill bundles, executable resources, or fifteen independent guides.
Universal mechanisms come first.
Tool-based `guidance_resolve` / `guidance_get` ships before MCP Resources and before the newer MCP Skills extension.
Critical startup text is bundled.
No network fetch occurs during MCP `initialize` just to obtain the mandatory invariant.
Progressive disclosure is measured.
The cutover must prove that reduced context does not reduce Live compliance, Task synchronization, or evidence quality.
Guidance publishing has release safety.
Mandatory guidance uses immutable revisions, canary/stable pointers, audited promotion, digest verification, and rollback.
Setup becomes deterministic.
`876 projects init` and `876 projects doctor` own installation, managed local contract files, drift detection, and readiness reporting.
Precedence uses two independent dimensions.
Enforcement strength and scope specificity are not collapsed into one simplistic hierarchy.
---
2. Final architectural principle
The target architecture is:
```text
┌─────────────────────────────────────────────────────────────────┐
│ L0 — Deterministic product behavior                             │
│ schemas • state machines • authorization • API capabilities     │
│ precise errors • output validation                              │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│ L1 — Server-computed compliance state                           │
│ Live observed? Tasks present? contract current? evidence ready? │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│ L2 — Stable warnings on mutating tools                          │
│ never a substitute for L0/L1; non-blocking unless fact-gated    │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│ L3 — Hard gates only on deterministic server facts              │
│ e.g. strict Run completion requirements                         │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│ L4 — Advisory / explanatory guidance                            │
│ AGENTS/CLAUDE • local Core • server instructions • cards • body │
└─────────────────────────────────────────────────────────────────┘
```
The durable product rule is:
> **Rules tell an agent what must be true. Skills and guides teach it how to perform a workflow well. Tools and schemas enforce facts the server can know. Compliance state reports what is objectively true. Runtime observation proves what actually happened.**
---
3. Current architecture and behavioral contract that must be preserved
This section gives an external reviewer enough current-state context to reason about the restructure without repository access.
3.1 Current repository entrypoints
The 876 monorepo currently has:
```text
AGENTS.md
CLAUDE.md
.agents/rules/876-projects-mcp.md
.claude/rules/876-projects-mcp.md
```
`AGENTS.md` and `CLAUDE.md` explicitly state that 876 Projects tracking and verified Live presence are mandatory.
The canonical Projects rule file currently serves two functions:
```text
compact runtime contract
<!-- detailed-guide -->
large detailed operating guide
```
`apps/projects-mcp/scripts/sync-instructions.mjs` reads the compact section and generates:
```text
apps/projects-mcp/src/instructions.ts
```
with a current hard ceiling of 450 words.
`apps/projects-mcp/src/vocabulary-instructions.ts` then combines the generated server instructions with canonical Projects vocabulary and writing guidance.
The V2 restructure preserves the useful separation:
```text
small universal truth
+
larger detailed guidance
```
but moves detailed guidance to the Projects server.
---
3.2 Mandatory Projects tracking
For authorized repository work, Projects is not opt-in.
Current scope includes:
implementation;
documentation work;
approved investigation;
explicit planning;
code review;
PR review;
CI investigation;
fixes;
verification;
PR updates;
direct/solo work;
root orchestrators;
delegated workers.
Ordinary discussion or speculation does not create implementation Runs merely because Projects exists.
Planning authorization does not imply implementation authorization.
---
3.3 Mandatory verified Live presence
Every actual root and worker Execution requires its own observed Live lease.
The following are explicitly insufficient:
```text
Execution.status = running
Run.status = implementing
HarnessSession registered
MCP connection open
Recent activity
adapter attached but unobserved
another execution's lease
```
Projects must be able to identify the exact Execution and an adapter-observed lease.
Live is evidence of actual runtime activity, not a project status flag.
---
3.4 Idle behavior
An interactive native session waiting for user input is not actively working.
Expected behavior:
```text
active native work
→ lease renews
→ Live

native session idle / waiting for input
→ renewal stops
→ lease expires
→ Recent/offline

work resumes
→ renewal resumes
→ Live
```
Lease expiry does not imply:
```text
Execution failed
Run failed
work completed
```
An open Run never keeps an idle runtime artificially Live.
---
3.5 Live verification boundaries
Current guidance requires renewed Live verification:
at startup;
before substantive work;
at major work boundaries;
during meaningful long checks;
before status/handoff;
after crash;
after manual resume;
after continuation;
after takeover.
Recovery is stronger than simply seeing an old Live value.
When continuing active work after interruption, Projects should observe:
```text
a fresh lease
+
a later increased leaseObservedAt
```
for the actual current runtime.
---
3.6 No synthetic presence
Projects forbids fake or model-driven presence.
Do not use:
sleeping heartbeat processes;
unrelated PIDs;
arbitrary child commands merely to keep a root Live;
detached timeout holders;
borrowed leases;
another Execution's session;
agent-written heartbeat spam.
Presence must come from a trusted harness/session/process observation path.
---
3.7 Intake and implementation lifecycle
Current implementation flow is approximately:
```text
development_work_prepare
        ↓
development_session_start
        ↓
Run created/resumed
        ↓
Execution registered
        ↓
Execution → running
        ↓
native todo/Projects Tasks synced
        ↓
presence integration
        ↓
observed Live lease
        ↓
implementation
```
`development_work_prepare` currently supports at most one `implementNow: true` Issue per call.
The restructured tool contract must make that deterministic constraint obvious rather than forcing agents to learn it by error.
---
3.8 Bounded discovery and record reuse
Projects intake is not an invitation to repeatedly crawl the entire workspace.
Current guidance prefers:
```text
one focused Issue lookup
+
inspection of plausible matches
+
reuse of returned IDs
```
Agents should reuse valid existing:
Project;
Issue;
Goal/Milestone;
Plan;
Run;
HarnessSession;
eligible Execution;
rather than duplicating records on each turn.
---
3.9 Planning versus implementation
Planning/approved investigation can use:
```text
Issue
Capture / Plan
```
without manufacturing an implementation Run merely for visibility.
Implementation uses a real Run/Execution.
A Plan is not authorization to implement.
---
3.10 Projects vocabulary
The current canonical work vocabulary includes:
```text
Software Entity
Goal
Milestone
Issue
Plan
Run
Step
Execution
Report
Verification
Cycle
```
Current meanings remain:
```text
Software Entity → what the application/system is
Goal            → substantial hierarchy/outcome grouping
Milestone       → observable result
Issue           → coherent change
Plan            → intended work
Run             → implementation attempt
Step            → meaningful stage inside a Run
Execution       → one agent/runtime's participation
Report          → what an Execution did
Verification    → structured evidence
Cycle           → scheduling/time box
```
Do not create Milestones merely from plan headings, waves, sequencing labels, or agent assignments.
Vocabulary remains canonical in one shared package and is not independently redefined in every guide.
---
3.11 Plans and immutable revisions
Non-trivial Issues should have current planning context.
Plan content is versioned rather than silently overwritten.
When intent changes, revise the logical Plan.
“Superseded” should represent replacement by another logical Plan, not ordinary editing.
Agents never fabricate historical Plans merely to satisfy strict completion policy.
---
3.12 Execution identity
Every actual runtime reports real identity where available:
harness;
provider;
model;
raw model identifier;
reasoning level;
native external session ID.
Do not copy identity from a parent, child, previous Run, other session, or provider default.
Unknown identity stays unknown.
A real runtime identity/model switch requires a new Execution when identity is immutable.
---
3.13 Multiple assignments in one native session
A native session is a runtime container, not a work item.
One native session may sequentially work on multiple Issues.
Each coherent assignment still needs the appropriate:
```text
Issue
Run when implementation is occurring
Execution
Task list
```
Do not move unrelated task/evidence state between assignments.
---
3.14 Tasks, todos, and Steps
Actionable work must be represented before substantive implementation.
Preferred source:
```text
native harness todo/checklist
```
Fallback:
```text
Projects Tasks
```
When native Task sync is enabled:
```text
run_tasks_sync
→ run_tasks_list readback
```
Use stable external task IDs.
Use action/result titles rather than generic:
```text
Pass 1
Phase 2
Step 3
```
unless those words genuinely belong to the user's domain.
Tasks represent actionable work.
Steps represent meaningful Run stages.
They are related but not interchangeable.
---
3.15 Harness-specific task behavior already differs
Known current examples:
Codex
native observer currently exposes turn/session lifecycle rather than a stable todo row contract;
task synchronization remains MCP-driven.
Muse
native lifecycle records describe execution behavior rather than a trusted native todo table;
task synchronization remains MCP-driven.
OpenCode
a native `todo.updated` plugin event provides stable fields such as `sessionID`, todo `id`, `content`, and `status`;
this can support an opt-in native Task bridge.
Claude
shared tasks exist, but Projects currently does not assume an undocumented private filesystem/task schema;
MCP-driven task sync remains the safe baseline.
Cline
checklist text currently does not provide trusted stable row identity for automatic synchronization;
MCP-driven task sync remains the baseline.
These facts belong in harness guidance, not in the always-loaded Core.
---
3.16 Live presence differs by harness
Current native interactive observers exist for Codex and Muse.
OpenCode needs the planned native/plugin lifecycle integration rather than using arbitrary child process wrappers.
One-shot actual harness commands can use process presence when the wrapper truly owns the process Execution.
---
3.17 Process presence ownership
PR #832 established an important invariant:
> A process wrapper may finish only the process Execution that it registered and owns.
A failing test/build command must never terminate a pre-existing interactive root merely because root lineage variables are present.
Further hardening is still required so an arbitrary child command also cannot falsely serve as Live proof for an interactive root.
---
3.18 Resume, continuation, and takeover
Decision:
Same actual runtime identity
→ reuse eligible nonterminal Execution.
Different native session or changed immutable runtime identity
→ create a new Execution under the valid existing Run where appropriate.
Do not mutate predecessor identity.
Record continuation honestly.
A replacement Execution is not a child delegation unless actual delegation occurred.
---
3.19 Delegation and Briefs
Before real dispatch:
root exists;
root presence has been verified;
Brief exists;
supported delegation/child lineage exists;
worker receives exact assignment identifiers;
worker binds its own real native session/Execution.
Do not create fake running workers before they actually start.
Briefs currently carry, as applicable:
objective;
acceptance criteria;
bounded scope;
allowed/forbidden paths;
source/dependency context;
Project;
Issue;
Run;
Brief ID;
assigned Step;
parent Execution when genuine delegation exists;
expected harness/model if requested;
actual identity reporting requirement;
delegated capabilities;
further-delegation permission;
output/report destination;
verification expectations;
development-link expectations.
This detailed field list moves to orchestration reference guidance, not the Core.
---
3.20 Worker versus orchestrator authority
Workers report their own bounded execution evidence.
Orchestrators govern shared lifecycle/integration state.
The final delegated bearer transport must enforce this server-side.
Guidance may explain it; authorization must enforce it.
---
3.21 Verification and Reports
Verification is structured evidence.
Tests, typecheck, lint, builds, review, and similar checks remain active work while they are running.
The Run/Step/Task state should reflect verification when verification is actually underway.
Executions produce Reports describing actual work.
Reports do not replace lifecycle state.
---
3.22 Completion ordering
Current principle remains:
```text
child Executions finish/reconcile
        ↓
Tasks / Steps / Verification / Reports / links reconcile
        ↓
runs_complete(... finalizingExecutionId = active root)
        ↓
root Execution becomes terminal
        ↓
presence stops
```
An assistant message ending is not equivalent to a Run being complete.
---
3.23 Development links and GitHub
Projects remains the work system of record.
Development links represent:
branch;
PR;
commit;
deployment.
GitHub `Fixes #...` should mean full resolution.
`Refs #...` should represent partial/reference relationship.
The planned durable reconciliation system will reconcile manual GitHub merges even when no agent is still alive.
---
3.24 Progressive software understanding
Projects also captures durable understanding of software through Software Entities and related documentation.
Agents must check supported capabilities rather than invent unsupported entity records.
The detailed workflow moves into planning/reference guidance.
---
3.25 Privacy and capture boundaries
Presence and task integration use the minimum lifecycle metadata necessary.
Projects does not need private chain-of-thought, prompts, transcript bodies, terminal output, or arbitrary tool payloads just to establish presence/task state.
Out-of-band capture remains policy-controlled.
This privacy boundary stays part of the Core/Presence design.
---
3.26 Tracking failure is non-blocking but never disposable
The current rule remains:
```text
tracking is mandatory
≠
temporary tracking success is an engineering execution gate
```
Attempt tracking before substantive work.
If Projects temporarily fails:
disclose;
preserve known facts;
continue only already-authorized work;
create/retain reconciliation obligation;
retry at the next defined boundary.
Never fabricate state just to “fix” tracking.
The long-term durable server-side reconciliation outbox supersedes reliance on local `.876/pending-tracking/` files as the primary recovery mechanism.
---
4. Compliance ladder — guidance must not be mistaken for enforcement
This is one of the most important V2 corrections.
L0 — deterministic tool/schema behavior
If the server can know or enforce it deterministically, encode it there.
Examples:
```text
allowed Run transitions
exactly-one fields
one implementNow
scope/authorization
output schema
completion blockers
identity immutability
```
The model should not need a Skill merely to know what values an API accepts.
---
L1 — server-computed compliance state
Intake and relevant Execution/Run responses should expose observable compliance state.
Illustrative:
```ts
type ProjectsComplianceState = {
  live: 'observed' | 'missing' | 'not-required' | 'unknown'
  tasks: 'present' | 'missing' | 'not-required' | 'unknown'
  guidance: 'resolved' | 'degraded' | 'not-resolved'
  repoContract: 'current' | 'stale' | 'missing' | 'edited-by-hand' | 'unknown'

  verification?: 'satisfied' | 'missing' | 'not-required'
  report?: 'present' | 'missing' | 'not-required'
  developmentLinks?: 'present' | 'missing' | 'not-required'

  warnings: ProjectsComplianceWarning[]
}
```
This state is visible to:
agent;
Live/detail UI;
diagnostics;
Console;
future health dashboards.
Do not report an unobservable claim such as “agent understood the guide.”
---
L2 — stable warnings
Mutating tools may return machine-readable warnings.
Examples:
```text
GUIDANCE_NOT_RESOLVED
LIVE_LEASE_MISSING
TASKS_MISSING
REPO_CONTRACT_STALE
MCP_INSTRUCTIONS_STALE
TRACKING_RECONCILIATION_PENDING
```
Warnings:
use stable codes;
carry remediation;
are observable;
are aggregatable;
do not themselves block already-authorized work.
---
L3 — hard gates only on objective server facts
Hard blocking is limited to policy facts already appropriate for server enforcement.
Example:
```text
strict Run completion
→ required Verification evidence absent
→ runs_complete rejected
```
Do not add:
```text
"the guide was not read"
```
as a hard gate.
Reading/understanding is not reliably observable across hosts.
This restructure adds no new engineering-execution blocking rule.
---
L4 — advisory explanation
This includes:
AGENTS/CLAUDE managed block;
local Core Contract;
bundled MCP server instructions;
inline guidance cards;
full guide bodies;
harness references.
Redundancy is intentional.
The “intake first” instruction should appear in:
managed AGENTS/CLAUDE block;
bundled server instructions;
first line of intake tool description;
intake response.
---
5. Guidance delivery model — cards inline, bodies on demand
Progressive disclosure must not mean the agent sees nothing important unless it happens to fetch a guide.
Every required guide therefore has a compact card.
```ts
type GuidanceCard = {
  slug: string
  revision: number
  enforcement: 'mandatory' | 'recommended' | 'optional'

  appliesWhen: string

  mustDo: string[]     // max 5
  neverDo?: string[]   // max 3

  digest: string

  uri: string
  fetchWith: 'guidance_get'
}
```
Targets:
```text
card <= 120 words
required direct-implementation cards inline <= 600 total words
full body target <= 2,500 words
```
Cards contain the load-bearing behavior.
Bodies contain the explanation, examples, rationale, and deeper workflow.
A model that never fetches the full body still receives the essential mandatory rules relevant to that work shape.
---
6. Bundled server instructions — no network during initialize
The V1 proposal to fetch current Core instructions at MCP startup is replaced.
MCP server instructions are bundled at package build time.
No guidance network call occurs during MCP `initialize`.
Reasons:
no startup latency dependency;
no remote failure mode for the most critical invariant;
host behavior around server instructions is advisory anyway;
detailed changes can still publish through the guidance registry without a package release.
Target:
```text
150–250 words
hard ceiling 450 words
```
First sentences must say, in effect:
```text
876 Projects tracking and verified Live presence are mandatory.
Perform Projects intake before substantive work and follow required guidance returned for the assignment.
```
Bundled instructions are generated from the same protected `projects-core` source used to generate local Core artifacts.
Intake returns:
```text
coreVersion
```
If MCP bundled Core is older than published stable Core:
```text
MCP_INSTRUCTIONS_STALE
```
is returned with remediation to update the MCP package/runtime.
Snapshot and word-budget tests are mandatory.
This also removes the current stale instruction-text test problem.
---
7. One source generates local Core surfaces
The Core invariant currently appears in several surfaces.
They must not be hand-maintained independently.
One protected seed/source generates:
```text
managed AGENTS.md block
managed CLAUDE.md block when needed
.agents/rules/876-projects.md
bundled MCP server instructions
bundled mandatory guidance cards
```
CI fails on drift.
---
7.1 Local Core file
Canonical customer/local file:
```text
.agents/rules/876-projects.md
```
Target:
```text
500–700 words
hard cap 900
```
It contains only universal requirements:
Projects mandatory;
Live mandatory;
authorization boundary;
intake-first;
load required guidance;
true runtime identity;
actionable Tasks/todos;
observed lease requirement;
no fabrication;
non-blocking recovery;
truthful completion/handoff.
It does not carry every workflow detail.
The file is fully CLI-managed.
Its header states that customer additions belong elsewhere.
---
7.2 Managed blocks
`AGENTS.md` and, where necessary, `CLAUDE.md` receive marker-delimited blocks:
```markdown
<!-- 876-projects:start contract=3 digest=sha256:... -->
...
<!-- 876-projects:end -->
```
`876 projects init` owns only these markers.
If `CLAUDE.md` already imports `AGENTS.md`, do not insert a duplicate Projects block there.
---
7.3 Compatibility alias
Inside the 876 monorepo only, retain compatibility:
```text
.agents/rules/876-projects-mcp.md
→ .agents/rules/876-projects.md
```
and matching Claude compatibility path where useful.
Customer repositories do not receive legacy aliases.
There is no reason to introduce a legacy filename into a repository that never had it.
---
7.4 Contract drift
`876 projects doctor` determines:
```text
current
stale
missing
edited-by-hand
```
using version + digest.
Intake returns the same `repoContract` state.
The contract's state is therefore visible both locally and in Projects.
---
8. V1 guidance catalog consolidated from fifteen guides to ten
The first release uses ten workflow guides plus separate harness guides.
This reduces resolver complexity and maintenance.
#	Slug	Enforcement	Applies when	Responsibilities
1	`projects-core`	mandatory	always	protected invariant, authorization, truthfulness, recovery
2	`projects-live-presence`	mandatory for active execution	implementation/review/verification/orchestration/worker	lease truth, idle, observation, boundaries, repair
3	`projects-tasks`	mandatory for implementation	implementation/worker	todos, sync, Task vs Step, split/complete semantics
4	`projects-implementation`	mandatory	direct implementation	intake, Run semantics, Execution, stages, completion
5	`projects-planning`	mandatory	planning/approved investigation	Issue/Plan, revisions, Goals/Milestones, software understanding
6	`projects-review-verification`	mandatory	review/verification/CI	findings, evidence, verifying stage, fix boundary
7	`projects-orchestration`	mandatory	orchestrated/parallel/mixed	root authority, fan-out, Briefs, child integration/completion
8	`projects-worker`	mandatory	worker role	worker scope, own state/report/evidence, shared authority limits
9	`projects-resume-recovery`	mandatory when triggered	continued/takeover/degraded tracking	resume decision, takeover, lease renewal proof, reconciliation
10	`projects-development-links`	recommended	branch/PR/commit/deploy exists	link semantics and GitHub reconciliation
Harness guides are separate and selected by runtime identity.
---
8.1 Run lifecycle
Valid Run transitions do not live only in prose.
The server exposes:
```ts
type RunLifecycleCapabilities = {
  allowedTransitions: string[]
  allowedCompletionResults: string[]
  completionBlockers: string[]
}
```
The `projects-implementation` body explains lifecycle semantics and intent.
The API remains authoritative.
---
8.2 Software understanding
The V1 standalone software-understanding guide is merged into planning because that is where Goals, Milestones, Plans, and Software Entity capability checks are normally needed.
Canonical vocabulary still lives in the shared Projects vocabulary package.
---
8.3 Orchestration references
Detailed reference material does not require a bundle manifest in V1.
Address small references through the same registry:
```text
projects-orchestration/brief-fields
projects-orchestration/delegation-lifecycle
projects-orchestration/integration-checklist
```
`guidance_get` can retrieve them.
This gives second-level progressive disclosure without Storage-backed skill bundles.
---
9. Simplified system-only V1 guidance data model
The first release stores system guidance only.
The schema reserves future fields but the API refuses non-system authoring until that feature exists.
---
9.1 Guidance artifact
```ts
type GuidanceArtifact = {
  id: string                 // gdnc_...
  slug: string
  name: string
  description: string

  kind:
    | 'core'
    | 'rule'
    | 'guide'
    | 'harness-guide'
    | 'reference'
    | 'template'

  ownerType: 'system'
  scopeType: 'system'

  enforcement:
    | 'mandatory'
    | 'recommended'
    | 'optional'

  status:
    | 'draft'
    | 'published'
    | 'retired'

  managedBy:
    | 'seed'
    | 'console'

  stableRevisionId?: string
  canaryRevisionId?: string

  protected: boolean

  createdAt: number
  updatedAt: number
}
```
Future widening reserves:
```text
ownerType
ownerId
scopeType
scopeId
```
but a DB constraint and admin validation permit only `system` in this release.
---
9.2 Immutable revision
```ts
type GuidanceRevision = {
  id: string
  guidanceId: string
  revision: number

  bodyMarkdown: string        // <= 32 KB

  card: GuidanceCard

  applicability: GuidanceApplicability

  enforcement:
    | 'mandatory'
    | 'recommended'
    | 'optional'

  checksum: string

  changeSummary?: string

  source:
    | 'seed'
    | 'console'
    | 'api'

  createdByUserId?: string

  createdAt: number
  publishedAt?: number
}
```
Applicability changes create a new revision.
That keeps content and targeting auditable together.
---
9.3 Deferred from V1
Do not build yet:
`GuidanceBinding`;
`GuidanceConflict`;
`GuidanceResource`;
Storage manifests;
`skill-bundle` format;
arbitrary static resource directory trees;
org/team/project/user authoring UI;
executable scripts.
These become justified when the real reuse/multi-scope requirements arrive.
---
10. Future two-axis precedence model
When non-system scopes are eventually enabled, resolution uses two independent axes.
Axis A — enforcement/trust
Protected system invariants cannot be weakened.
Mandatory beats recommended/optional.
Axis B — specificity
Among mandatory rules:
```text
system
> organization
> team
> project
> repository
> user
```
A narrower mandatory rule may add restrictions but not remove broader mandatory requirements.
Among recommended/optional guidance:
```text
user
> repository
> project
> team
> organization
> system
```
This allows a personal preference to override a broad recommendation without weakening mandatory policy.
Same-tier contradictory rules eventually return:
```text
requires-user-review
```
Conflict machinery is deferred until multiple editable scopes actually exist.
Every resolved item eventually includes provenance:
```text
scopeType
scopeId
trustTier
```
---
11. Transport order — universal tools first
The registry is transport-neutral.
All transports must return digest-identical content.
Implementation order:
```text
1. tools
2. MCP Resources
3. MCP Skills extension after spike
```
---
11.1 Tool baseline
Ship only two new universal guidance tools:
```text
guidance_resolve
guidance_get
```
Avoid a permanent third `guidance_list` tool.
Listing/catalog behavior can be:
```text
guidance_resolve({ mode: 'catalog' })
```
or `guidance_get` without a slug, depending on final schema design.
Keep tool-listing context small.
---
11.2 Resources
After the tool path is proven:
expose immutable stable resource URIs;
include digest/cache metadata;
parity-test content against `guidance_get`.
---
11.3 MCP Skills extension
Treat Skills as an optimization/integration, not as the initial dependency.
Before implementing the full Skills path, run a spike to verify:
target SDK support;
target protocol support;
at least one primary harness actually surfaces server-published Skills to the model.
Only then commit to the extension.
The tool path remains supported even after Skills exists.
---
12. Guidance resolver
The resolver is a pure deterministic domain function over:
```text
published revision set
+
Projects runtime/work context
```
Illustrative input:
```ts
type GuidanceResolveInput = {
  projectId?: string
  issueId?: string
  runId?: string
  executionId?: string

  workIntent:
    | 'planning'
    | 'implementation'
    | 'review'
    | 'verification'
    | 'investigation'
    | 'documentation'
    | 'reconciliation'

  executionPattern?: string
  role?: string
  currentLifecycleState?: string

  mode?: 'resolve' | 'catalog'
}
```
Do not trust model self-report for harness selection if an Execution exists.
Resolve harness from Execution identity.
Output:
```ts
type GuidanceResolveResult = {
  required: ResolvedGuidance[]
  recommended: ResolvedGuidance[]
  optional: ResolvedGuidance[]

  coreVersion: number

  repoContract:
    | 'current'
    | 'stale'
    | 'missing'
    | 'edited-by-hand'
    | 'unknown'

  harnessUnknown?: boolean

  stale?: boolean
  guidanceDegraded?: boolean

  resolutionVersion: string

  warnings: ProjectsComplianceWarning[]
}
```
Each required resolved item includes its card inline.
---
13. Intake integration
The agent should not need to remember a separate resolver before doing work.
Preferred end state:
```text
projects_intake
```
or an evolved wrapper around:
```text
development_work_prepare
```
returns:
canonical Projects identifiers;
work intent;
tracking warnings;
compliance state;
required/recommended guidance cards;
`coreVersion`;
`repoContract`;
harness status where known.
The first line of the tool description should explicitly say:
> Call this before substantive authorized work.
If `projects_intake` is introduced, define whether it wraps or replaces `development_work_prepare` before implementation; do not keep two overlapping high-level intake APIs indefinitely without clear roles.
---
14. Dynamic guidance deltas
Guidance can become relevant after intake.
Examples:
Direct → delegation
```text
projects-orchestration
projects-worker
```
Run enters verification
```text
projects-review-verification
```
Resume/takeover
```text
projects-resume-recovery
```
Tracking degrades
```text
projects-resume-recovery
```
Tool responses return IDs/cards or deltas only.
Do not repeatedly dump full bodies into mutation responses.
Dedupe:
```text
same guidance revision
+
same Execution
→ hint once
```
unless a new defined boundary requires re-resolution.
---
15. Harness-specific guidance
Harness guidance remains narrow.
It covers only actual integration differences:
native session identity;
MCP reload/new-session behavior;
native task source;
native presence adapter;
delegated launch;
version quirks;
verified known issues.
Universal Projects lifecycle belongs in universal guides.
---
15.1 Harness is derived from Execution
When an Execution exists:
```text
execution.harnessKey
```
is authoritative for resolver selection.
A model cannot select a different harness guide by claiming to be something else in text.
If harness identity is unknown:
```text
generic guidance
+
harnessUnknown: true
```
---
15.2 Known issues expire
Harness guides may include temporary known issues:
```ts
type KnownIssue = {
  id: string
  summary: string
  workaround: string

  appliesTo?: string
  linkedIssueId?: string

  fixedIn?: string

  reviewBy: number
}
```
Console flags stale `reviewBy` entries.
A known issue is never a substitute for fixing the root defect.
---
15.3 Initial guides
Start with verified content:
```text
Codex
Muse
OpenCode
```
Other harness records remain draft/minimal until behavior has been verified.
Do not publish empty “support” guides.
---
16. Tool-contract quality program
The MCP restructure must fix product contracts at the same time.
Guidance is not a workaround database.
---
16.1 Populated output-schema round-trip CI
Every tool receives a representative populated server object fixture.
That fixture must validate against the advertised MCP output schema.
This specifically prevents defects such as:
```text
empty developmentLinks → works
populated developmentLinks → output schema rejects extra properties
```
Use one canonical schema source wherever possible.
---
16.2 Turn real harness failures into regression tests
The recent OpenCode/Muse failure inventory becomes the starting corpus.
Examples:
missing `runs_list.ref`;
missing `runs_create.executionPattern`;
misleading exactly-one Plan body error;
multiple `implementNow`;
invalid Run transitions;
strict completion gap;
development-link output schema mismatch;
wiki revision conflict ergonomics;
process presence ownership;
known-red instruction assertion;
delegated worker auth startup.
For product defects, test the intended corrected behavior.
For normal agent errors, improve schemas/descriptions/errors where the server can cheaply prevent guesswork.
---
16.3 Tool description budget
Tool descriptions should be constraint-first and concise.
Target:
```text
<= 60 words/tool
```
Measure total tool-listing token cost.
Do not solve context overload in rules while bloating every tool description.
---
16.4 Run lifecycle capabilities
Return:
```ts
{
  allowedTransitions: [...],
  allowedCompletionResults: [...],
  completionBlockers: [...]
}
```
Invalid transition errors include the allowed set.
---
16.5 Standard errors
Use a stable envelope:
```ts
type ProjectsToolError = {
  code: string
  message: string

  details?: {
    expected?: unknown
    received?: unknown
    allowed?: unknown[]
    remediation?: string
  }
}
```
Maintain an error-code registry for telemetry and documentation.
---
16.6 Known concrete defects to fix
P0 — `issue_development_links`
Unify server response and MCP output schemas.
Add populated-link regression test.
Remove Live-scope workaround after the tool is fixed.
P0/P1 — Run transitions
Make the state machine discoverable.
Consider whether a canonical transition operation would simplify `runs_update` versus `runs_complete`, but preserve lifecycle audit semantics.
P1 — Plan exactly-one validation
Return separate accurate errors for:
```text
neither supplied
both supplied
```
P1 — `development_work_prepare`
Make the single-`implementNow` constraint explicit in schema/tool metadata.
P1 — historical strict-policy reconciliation
Add a legitimate administrative reconciliation path for old Runs whose evidence never existed.
Required audit fields include:
```text
reconciliationBasis
named actor
source evidence
timestamp
```
This path must not be callable as a normal bypass on a fresh Run.
P0/P1 — delegated bearer authentication
Secret-less worker:
```text
delegation token only
→ MCP starts
→ token verifies
→ worker-scoped reads/writes succeed
→ operator calls fail
```
Never give root/operator secret to a delegated worker.
P1 — OpenCode interactive Live
Use real OpenCode session/plugin lifecycle.
Target:
```text
active → Live
idle → offline
resume → Live
```
Already merged — process finalization safety
Keep PR #832 regression coverage.
Add future lease-ownership hardening so arbitrary children cannot falsely make the interactive root Live.
P1 — known-red baseline
Fix stale `server.test.ts` instruction assertion as part of the static/bundled instruction refactor.
---
17. Release safety for guidance
Mandatory guidance is a supply-chain-like control surface.
Publishing must not instantly and irreversibly affect every agent.
---
17.1 Stable and canary channels
Each artifact has:
```text
stableRevisionId
canaryRevisionId
```
Mandatory/protected changes publish to canary first by default.
Canary targeting can initially be limited to known internal/dogfood Projects/harnesses.
Promotion to stable is a separate audited operation.
---
17.2 Rollback
Rollback changes the channel pointer.
Published revision bodies remain immutable.
`protected` artifacts cannot be retired.
`projects-core` is protected.
---
17.3 Digest verification
Each card carries the body digest.
MCP verifies the fetched body matches.
This guards against accidental corruption and cache poisoning.
Cryptographic signatures can wait until customer-authored content increases the trust complexity.
---
17.4 Seed versus Console ownership
Initial system content can be authored/reviewed in repository seed files.
Seed sync:
```text
artifact missing
→ create

seed checksum changed
→ create draft revision

never auto-publish
```
When an artifact becomes:
```text
managedBy = console
```
seed sync stops creating drafts for it and reports drift only.
This prevents dual sources of truth.
---
17.5 Trust tiers and delimiters
Future content is labeled:
```text
system
organization
team
project/repository
user
```
Lower-trust content appears after higher-trust content and is clearly delimited.
Standing rule:
> Lower-tier guidance cannot override protected system invariants.
---
18. Offline, cache, and timeout behavior
No network call is required during MCP initialization.
---
18.1 Immutable body cache
Published revisions are immutable.
Cache by digest indefinitely.
Use memory plus a user-level 876 disk cache.
The cache location should belong to the 876 runtime, not the repository.
---
18.2 Resolver cache
Resolver output is mutable because channels/scopes can change.
Cache briefly:
```text
<= 5 minutes suggested starting value
```
keyed by normalized resolver input + relevant channel/version state.
Tune from baseline measurements.
---
18.3 Resolver failure
Order:
```text
current resolver request fails
        ↓
use last-known-good resolution for same input
        ↓
mark stale: true

no prior resolution
        ↓
serve bundled cards for mandatory applicable baseline
        ↓
guidanceDegraded: true
```
Detailed bodies may be unavailable.
The mandatory invariant remains available from:
managed local block;
local Core;
bundled server instructions;
bundled mandatory cards.
---
18.4 Timeouts
Suggested starting point:
```text
3 seconds for guidance resolve/get network operations
```
Tune using real latency.
Timeouts never block already-authorized engineering indefinitely.
---
18.5 Re-resolution points
Re-resolve at:
startup/intake;
role change;
topology/delegation change;
resume/takeover;
verification boundary;
reconciliation boundary.
Do not silently replace the current work contract mid-tool-step.
---
19. Setup and onboarding
External setup must be deterministic.
The agent should invoke trusted setup tooling rather than manually constructing files.
---
19.1 Commands
```text
876 projects init
876 projects init --dry-run
876 projects init --harness <key>
876 projects init --all-installed

876 projects doctor
876 projects doctor --check
```
Responsibilities:
`876 mcp ensure <harness>`
→ machine/harness MCP registration.
`876 projects init`
→ repository Projects contract + readiness; may call `mcp ensure`.
---
19.2 `876 projects init`
Idempotent behavior:
identify repo root;
detect current/selected harnesses;
ensure MCP registration through trusted adapter;
inspect AGENTS/CLAUDE import structure;
insert/update managed block only;
create/update fully managed `.agents/rules/876-projects.md`;
add compatibility alias only in the 876 monorepo;
verify auth;
verify MCP activation;
report Live capability;
report reload/restart/new-session requirement;
never install full guidance library locally.
---
19.3 Corrupted markers
If markers are present but malformed/corrupted:
```text
refuse destructive repair
explain detected problem
show safe remediation
```
Do not guess around customer instruction files.
---
19.4 Harness pointer files
Not every harness necessarily reads `AGENTS.md`.
Before implementing pointer files, verify each harness's actual documented discovery behavior.
Only when a detected harness requires it:
```text
write minimal pointer/import in native location
```
Do not create files for uninstalled harnesses.
---
19.5 MCP-only degraded setup
If MCP is connected but the repo local contract is absent:
Projects still works;
bundled instructions still tell the agent to perform intake;
intake reports `repoContract: missing`;
remediation recommends `876 projects init`.
Do not silently treat that setup as fully healthy.
---
19.6 Manual setup parity
Expose the exact current managed-block content as an MCP/resource/tool-readable artifact.
Manual/CLI-less installation can therefore write byte-identical content.
---
19.7 Cloud/fleet environments
For immutable images and ephemeral workers:
```text
876 projects doctor --check
```
can run during image build/CI.
Orchestrator Briefs continue to include the Core reference and exact Projects identifiers so workers are not solely dependent on repository discovery files.
MCP-only mode remains a safety net, not the preferred fully healthy state.
---
20. Console administration
Console remains the staff/system administrative surface.
Add:
```text
Console
→ Projects
→ Agent Guidance
```
Suggested sections:
```text
Catalog
Core Contract
Guides
Harnesses
Revisions
Canary / Releases
Usage / Health
```
Future:
```text
Customer Rules
Teams
Uploads
```
---
20.1 Catalog
Show:
name;
slug;
kind;
enforcement;
status;
managedBy;
stable revision;
canary revision;
harness targeting;
work-intent targeting;
protected;
last published;
author.
---
20.2 Editor
Editing creates a draft immutable revision.
Support:
Markdown;
card editor/generator;
applicability;
enforcement;
change summary;
preview.
Do not edit published revision bodies in place.
---
20.3 Resolver preview
Console should simulate:
```text
Harness: OpenCode
Role: root
Intent: implementation
Pattern: direct
Lifecycle: implementing
Project: 876 Projects
Channel: canary
```
and show:
```text
Required
Recommended
Optional
Core version
cards
provenance
warnings
```
This makes resolution explainable.
---
20.4 Harness matrix
Render capability state from the runtime adapter registry.
Do not manually duplicate capability truth in Console content.
Guide text can explain.
Runtime capability remains authoritative.
---
20.5 Audit and permissions
Audit:
artifact creation;
draft revision;
publish to canary;
promote to stable;
rollback;
protected changes;
managedBy transition.
Suggested permissions:
```text
projects.guidance.read
projects.guidance.write
projects.guidance.publish
projects.guidance.system
```
Protected system Core requires the highest appropriate staff authority.
---
21. Admin/runtime API
Illustrative admin surface:
```text
GET    /v1/admin/projects/guidance
POST   /v1/admin/projects/guidance
GET    /v1/admin/projects/guidance/:id
PATCH  /v1/admin/projects/guidance/:id

GET    /v1/admin/projects/guidance/:id/revisions
POST   /v1/admin/projects/guidance/:id/revisions

POST   /v1/admin/projects/guidance/:id/publish-canary
POST   /v1/admin/projects/guidance/:id/promote-stable
POST   /v1/admin/projects/guidance/:id/rollback
POST   /v1/admin/projects/guidance/:id/retire

POST   /v1/admin/projects/guidance/resolve-preview
```
Runtime:
```text
POST /v1/organizations/:orgId/guidance/resolve
GET  /v1/organizations/:orgId/guidance/:slug
GET  /v1/organizations/:orgId/guidance/:slug/revisions/:revision
```
Even while V1 supports only system content, organization context can still be relevant for canary selection and future compatibility.
---
22. Future customer/team/project/user guidance
Not part of this release.
The schema is intentionally future-ready.
Future goals remain:
create/upload once;
synchronize automatically through Projects;
use from multiple machines;
use from hosted/cloud agents;
scope to organization/team/project/repository/user;
keep provenance;
prevent lower-tier content from overriding protected system policy.
---
22.1 Future content restrictions
Customer-authored V1 of that future feature should support:
Markdown instructions;
templates;
static structured text/files.
Do not enable arbitrary executable scripts without a separate trust model including sandboxing/approval/signing/host consent.
---
22.2 Prerequisites before non-system editing
Before org/team/project/user content ships:
bindings/reuse model;
conflict detection;
trust/provenance handling;
tenant isolation tests;
customer permissions;
content safety limits;
precedence tests.
---
23. Measurement and non-inferiority
Progressive disclosure is successful only if context falls without measurable compliance regression.
Capture baseline before cutover.
---
23.1 Baseline metrics
Measure by harness where possible:
tokens in current Projects rule file;
tokens in AGENTS/CLAUDE Projects content;
tool-listing tokens;
guidance/session-start tokens;
time to first tracked action;
percentage of Executions with observed Live lease within N minutes;
percentage of implementation Runs with Tasks synced;
completion-with-evidence rate;
tool errors by tool × harness × error code.
Do not capture model reasoning or private transcript content for these metrics.
---
23.2 Initial targets
Starting targets to validate/tune:
```text
>= 70% reduction in session-start guidance tokens

no statistically meaningful drop in:
- Live observed rate
- Task synchronization rate
- completion-with-evidence rate
```
Do not finalize the exact statistical window/threshold until baseline volume is known.
---
23.3 Shadow mode
Before the monolithic guide is removed:
```text
old rules still active
+
new resolver runs silently
+
log what it would have resolved
```
Use this to inspect:
missing guides;
over-selection;
bad cards;
harness selection;
context budget.
---
23.4 Scenario evals
Script repeatable scenarios per primary harness:
direct implementation;
planning only;
PR review;
orchestrator with two workers;
crash/resume/takeover;
Projects API outage;
stale local contract;
missing local contract;
unknown harness;
Run transition error;
verification/completion;
manual merge/reconciliation when available.
---
23.5 Per-harness canary cutover
Do not switch every harness simultaneously.
Use canary/stable guidance channels and controlled dogfood windows.
OpenCode's full Live-capable label remains gated on native interactive presence implementation.
---
24. Guidance telemetry becomes Guidance Exposure
Rename:
```text
GuidanceUsage
```
to:
```text
GuidanceExposure
```
because the system can observe delivery but not understanding.
Events only:
```text
resolved
read
activated
```
where the host actually exposes those events.
Sample/aggregate.
Do not record private prompts, model reasoning, or transcript bodies.
Deduplicate guidance hints by:
```text
executionId + guidanceRevisionId + hintKind
```
---
25. Parallel implementation tracks
Do not serialize independent work behind the guidance registry.
---
Track A — tool correctness and auth
Start immediately.
Includes:
development-link schema fix;
Run transition capabilities/errors;
Plan validation error fix;
one-`implementNow` schema/documentation;
known-red instruction baseline;
historical strict-policy reconciliation design/implementation;
delegated bearer authentication;
populated schema round-trip CI;
standardized error envelope.
This track is independently valuable.
---
Track B — Guidance MVP
B0 — baseline and editorial migration
Before cutover:
collect D14 baseline;
editorially split current monolithic guide into the ten-guide catalog;
create cards;
map all retained current behavior;
create protected Core source.
Do not mechanically split headings and publish them.
---
B1 — shared contracts and pure resolver
Implement shared types/schemas and a deterministic pure resolver.
Test:
```text
published set + context → exact resolution
```
---
B2 — API registry and release channels
Implement:
artifact;
immutable revision;
seed import;
draft;
canary;
stable;
rollback;
protected behavior;
audit;
digest.
System scope only.
---
B3 — universal MCP tools + intake integration
Implement:
```text
guidance_resolve
guidance_get
```
Integrate required cards/compliance state into intake.
Turn shadow mode on.
---
B4 — cutover
After baseline/shadow validation:
slim generated local Core;
managed AGENTS/CLAUDE block;
bundled server instructions;
bundled mandatory cards;
monorepo compatibility alias;
per-harness canary removal of giant guide requirement.
This is the actual progressive-disclosure cutover.
---
B5 — lifecycle hints
Add delta hints for:
```text
delegate
verify
resume
reconcile
complete
```
Deduplicate per revision/Execution.
---
B6 — MCP Resources
Expose immutable resources.
Add digest/content parity tests.
---
B7 — Skills spike and optional implementation
Verify SDK/protocol/host behavior first.
If it passes, implement Skills as an additional transport.
If not, the tool/resource architecture remains complete.
---
B8 — Console admin
Only after cutover is proven:
catalog;
editor;
cards;
canary/stable promotion;
rollback;
preview;
harness matrix;
audit.
Seed files reviewed through PRs are sufficient for early dogfood.
---
B9 — guidance analytics/dashboard
Build dashboards from real exposure/compliance/error data.
---
Track C — setup
Can start after B1 contracts exist.
Implement:
`876 projects init`;
`--dry-run`;
harness selection;
marker-safe edits;
managed Core;
`876 projects doctor`;
`doctor --check`;
fixture tests.
Finalize server-version/drift interactions after B4.
UI onboarding follows.
---
Track D — harness guidance and presence
Start after B3.
Publish verified:
```text
Codex
Muse
OpenCode
```
OpenCode native presence is a sub-track.
It gates only OpenCode's fully Live-capable status, not the whole guidance system.
---
Track E — durable reconciliation
Independent of guidance.
Implement:
server reconciliation outbox/obligation;
retry/drift detection;
GitHub merge webhook reconciliation;
child→parent reconciliation.
Once real behavior lands, update `projects-resume-recovery` so it documents durable server behavior rather than local fallback as the primary model.
---
26. Suggested code organization
Illustrative only; follow actual repository conventions.
Shared:
```text
packages/projects/src/guidance/
├── types.ts
├── schemas.ts
├── resolver.ts
├── cards.ts
└── index.ts
```
Projects API:
```text
apps/projects-api/src/modules/guidance/
├── guidance.routes.ts
├── guidance.controller.ts
├── guidance.service.ts
├── guidance.repository.ts
├── guidance.resolver.ts
├── guidance.validation.ts
├── guidance.admin-routes.ts
├── guidance.seed.ts
└── guidance.errors.ts
```
MCP:
```text
apps/projects-mcp/src/guidance/
├── register.ts
├── resolve-tool.ts
├── get-tool.ts
├── resources.ts
├── skills-extension.ts
├── fallback.ts
├── cache.ts
└── parity.test.ts
```
Agent runtime:
```text
packages/agent-runtime/src/projects/
├── init.ts
├── doctor.ts
├── contract.ts
├── markers.ts
└── readiness.ts
```
Console:
```text
apps/console/src/app/(app)/projects/guidance/
├── page.tsx
├── [guidanceId]/
├── harnesses/
├── releases/
└── _components/
```
---
27. Seed/editorial migration strategy
Create controlled system seed content in-repo for dogfood.
Each seed entry includes:
stable slug;
body;
card;
applicability;
enforcement;
protected flag.
Sync by checksum.
Rules:
```text
missing artifact
→ create

changed seed + managedBy=seed
→ create draft

changed seed + managedBy=console
→ report drift only

never auto-publish
```
Migration from the existing giant guide is editorial.
Use the mapping below.
---
28. Existing monolithic content → final destination
Existing content	Final destination
Projects mandatory	local Core + bundled server instructions + Core card
Live mandatory	local Core summary + server instructions + `projects-live-presence`
authorization	Core
intake	`projects-implementation` / `projects-planning` + intake tool
bounded discovery	implementation/planning guides
Plan semantics/revisions	`projects-planning`
valid Run transitions	API capabilities
Run lifecycle semantics	`projects-implementation`
model/harness identity	Core summary + harness guide
Tasks/todos	Core summary + `projects-tasks`
Steps	implementation/orchestration guide
native task adapters	harness guides
Live mechanics	`projects-live-presence` + harness guide
resume/takeover	`projects-resume-recovery`
multiple assignments/session	implementation/recovery
Brief field list	orchestration reference
orchestration authority	`projects-orchestration`
worker authority	`projects-worker`
Verification	`projects-review-verification`
Reports	worker/orchestration/implementation completion sections
GitHub/development links	`projects-development-links`
direct completion ordering	`projects-implementation`
child completion ordering	`projects-orchestration`
software vocabulary/entities	canonical vocabulary + `projects-planning`
outage recovery	Core summary + `projects-resume-recovery`
local pending-tracking fallback	recovery guide; later superseded by outbox
capture/privacy	Core privacy summary + relevant harness/reference
native commands	harness-specific reference
deterministic tool constraints	tool schema/description/API, not prose
historical defect workarounds	temporary expiring harness known issue only if unavoidable
---
29. Acceptance criteria
The restructure is ready when all applicable items below are true.
Core architecture
Projects tracking remains explicitly mandatory.
Verified Live presence remains explicitly mandatory for actual active root/worker executions.
`.agents/rules/876-projects.md` is generated/versioned, target 500–700 words, hard cap 900.
Legacy `876-projects-mcp.md` compatibility exists only in the 876 monorepo.
Full detailed guidance is no longer required in every agent's initial context.
Projects API owns published detailed system guidance.
Immutable revisions, audit, canary/stable, promotion, rollback, protected Core exist.
Server/MCP
Bundled MCP server instructions target 150–250 words and are <= 450.
No guidance network call occurs during MCP initialize.
Bundled instructions are snapshot-tested and budget-tested.
`guidance_resolve` and `guidance_get` are the baseline transport.
Intake returns cards for all required guides inside the defined inline budget.
Intake reports `coreVersion`.
Intake reports `repoContract`.
Intake exposes machine-readable compliance state/warnings.
MCP Resources, if implemented, return digest-identical content to the tool path.
MCP Skills discovery is required only if the B7 spike proves viable.
Tool/Resource/Skills parity tests exist for every enabled transport.
Local setup
Managed AGENTS/CLAUDE blocks, local Core, bundled instructions, and bundled cards are generated from one protected source.
CI fails when generated copies drift.
`876 projects init` is idempotent.
`876 projects init --dry-run` shows every proposed mutation.
Init never edits customer content outside managed markers.
Init handles empty repo, AGENTS only, CLAUDE only, both, imports, existing customer rules, old 876 monorepo rules, and corrupted markers.
`876 projects doctor` reports current/stale/missing/edited contract.
`876 projects doctor --check` exits nonzero when the repository contract is unhealthy.
Activation status distinguishes ready/reload/restart/new-session/unsupported/failed.
MCP-only mode remains functional but visibly degraded.
Tool correctness
Every tool has at least one populated output fixture validated against advertised output schema.
`issue_development_links` populated responses validate.
Run responses expose lifecycle capabilities.
Invalid transitions return allowed values.
Plan exactly-one validation is precise.
`development_work_prepare` exposes one-`implementNow` constraint.
standard error code/remediation envelope exists.
recent real harness failures have regression tests where they represent product behavior.
Harnesses
Harness guide selection comes from Execution identity.
Unknown harness returns generic guidance plus a flag.
Harness known-issue entries have `reviewBy` and are flagged when stale.
Runtime capability remains authoritative over guide prose.
OpenCode is not called fully Live-capable until native interactive presence passes active→Live→idle→offline→resume→Live.
Release safety
protected guidance publishes through canary before stable by default.
promotion and rollback are audited.
fetched bodies are verified against card digest.
seed/Console ownership prevents competing automatic sources.
Offline/degraded
last-known-good resolver result is used on transient failure when available.
bundled mandatory cards are available when there is no resolution cache.
guidance failures never erase the mandatory invariant.
authorized work is not newly blocked merely because guidance fetch failed.
reconciliation obligation remains visible.
Metrics/non-inferiority
baseline metrics are captured before cutover.
shadow-mode resolution is exercised before each primary-harness cutover.
session-start guidance tokens fall by the agreed target margin.
Live-observed rate does not show statistically meaningful degradation.
Task-sync rate does not show statistically meaningful degradation.
completion-with-evidence rate does not show statistically meaningful degradation.
tool-listing tokens are measured and description budgets enforced.
Future readiness
schema reserves future scope/owner fields but admin API only accepts system scope in this release.
user/team/org authored content remains out of scope.
executable uploaded skills/scripts remain out of scope.
future precedence/provenance design is documented.
no current simplification requires a destructive schema redesign to add bindings/conflicts later.
---
30. Review questions and recommended positions
30.1 Will progressive disclosure lower compliance?
It might.
Mitigations:
mandatory cards inline;
compliance state;
redundant intake-first instruction;
shadow mode;
per-harness scenario evals;
canary cutover;
non-inferiority targets.
Do not assume smaller context is automatically safer.
---
30.2 Are server instructions enough?
No.
They are one advisory rung.
Use deterministic L0 behavior, L1 compliance state, L2 warnings, limited L3 fact-gates, and L4 guidance.
---
30.3 Should the local Core exist?
Yes.
It provides zero-network repository-visible truth across harnesses.
But it must stay small, generated, versioned, and drift-checked.
---
30.4 How should mid-run changes behave?
Do not silently swap large contracts mid-step.
Re-resolve at known boundaries.
Return guidance IDs/cards/deltas.
Deduplicate hints.
Critical future security changes may require a separate explicit emergency-policy design; ordinary workflow guidance waits for a boundary.
---
30.5 Is it safe to reserve future scopes now?
Yes.
Reserve nullable/widenable columns but constrain active V1 values to system.
Do not implement bindings/conflicts/editing for scopes that do not yet exist.
---
30.6 How is server guidance protected?
Through:
immutable revisions;
digests;
protected artifacts;
canary/stable;
audited promotion;
rollback;
trust/provenance tiers;
later signatures when customer content exists.
---
30.7 Why DB-backed instead of repo-only?
Because the intended product needs:
Console management;
audit;
canary rollout;
future scoped content;
cross-machine access;
no customer-repo commit for every guidance improvement.
Repository seed files remain useful for dogfood review until Console takes ownership.
---
30.8 Can the model choose the wrong harness guide?
Not when resolver uses `Execution.harnessKey`.
Unknown identity falls back to generic guidance.
---
30.9 Is telemetry safe?
Yes if it records only operational events/aggregates.
Never capture reasoning, prompts, or transcript bodies merely to measure guidance.
---
30.10 What if Projects is down?
Use:
local Core;
bundled instructions;
bundled mandatory cards;
last-known-good cached resolution.
Continue only already-authorized work and preserve reconciliation obligation.
---
30.11 How do cloud fleets work?
Use:
`doctor --check` in image builds/CI;
runtime MCP readiness;
exact Core reference and Projects IDs in Briefs;
MCP-only degraded fallback when repo files are unavailable.
---
31. Assumptions and verification items
Before locking specific implementation details, verify:
MCP Skills extension adoption, SDK support, and target protocol compatibility.
Primary OpenAI docs for server instructions/tool metadata behavior.
Native repository instruction discovery for each supported harness.
Actual baseline before freezing numeric budgets.
No new hard gates beyond objectively enforceable existing policy behavior.
Whether `projects_intake` should wrap/replace `development_work_prepare` or whether `development_work_prepare` should simply evolve into the canonical intake.
How canary organizations/projects/harnesses are selected in the first internal release.
Whether the user-level cache belongs under `~/.876/cache/guidance` or another existing runtime state root.
Whether stable/canary pointers belong directly on `GuidanceArtifact` or in a small release-channel table once multi-scope content exists.
Exact statistical definition/window for non-inferiority.
Recommended starting values, not immutable requirements:
```text
>=70% guidance-token reduction
3 second guidance timeout
<=5 minute resolver cache
<=60 words/tool description
<=120 words/card
500–700 word local Core target
900 word Core hard cap
150–250 word server instruction target
450 word server instruction hard cap
```
---
32. External references retained from V2 review
These are public patterns to verify against primary sources during implementation:
Azure MCP: rules-derived initialize instructions plus dedicated best-practice tools  
https://devblogs.microsoft.com/all-things-azure/teaching-the-llm-good-habits-how-azure-mcp-uses-best-practice-tools/
MCP server instructions discussion for ChatGPT Apps / Claude connectors  
https://sunpeak.ai/blogs/mcp-server-instructions-chatgpt-claude
MCP server-instructions community guide  
https://glama.ai/mcp/servers/@TRANZACT/tempo-filler-mcp-server/blob/b9db692bd9f2cc24b72f7f081fb23d751d4d7d0f/docs/mcp-server-instructions-guide.md
Context7 single-command setup pattern  
https://github.com/matt00009/context7
Windmill managed context-file pattern  
https://www.windmill.dev/docs/misc/guides/local_dev_with_ai.md
agent-setup `.agents/` source / generated harness configuration pattern  
https://github.com/latentevals/agent-setup
Makerkit focused AGENTS pattern  
https://makerkit.dev/docs/tanstack-supabase/installation/ai-agents
Stagehand docs-as-MCP pattern  
https://docs.stagehand.dev/first-steps/ai-rules
Also retain the V1 references in the archival appendix for review.
---
33. Final intended product experience
New customer repository
```text
User connects 876 Projects
        ↓
runs 876 projects init
        ↓
trusted runtime ensures MCP
        ↓
managed Core block/file installed
        ↓
doctor reports activation/auth/Live capability
        ↓
restart/new session if required
```
No full rule library is copied into the repo.
---
Direct implementation
```text
agent sees Core invariant
        ↓
calls intake
        ↓
server returns cards:
  projects-core
  projects-live-presence
  projects-tasks
  projects-implementation
  harness-specific guide if applicable
        ↓
agent fetches body only where needed
        ↓
Projects compliance state exposes
  repo contract
  task state
  Live state
        ↓
implementation
```
---
Orchestration begins later
```text
root delegates
        ↓
response returns guidance delta
        ↓
projects-orchestration
projects-worker / references as applicable
        ↓
children receive scoped Brief + Core reference
```
---
Another machine / cloud worker
Canonical detailed guidance is server-side.
The machine does not need a synchronized local folder of every 876 rule.
It needs:
runtime/MCP;
small Core contract where repo files are available;
exact Projects assignment;
server resolution.
---
34. Final principle
The restructure succeeds only if it simultaneously achieves all four:
```text
less always-loaded context
+
equal-or-better compliance
+
better deterministic tool contracts
+
central, safe, versioned distribution
```
The final design should be summarized as:
> **Keep mandatory truth small and unavoidable. Compute compliance from facts. Put deterministic constraints in tools. Deliver workflow knowledge progressively. Version and release guidance like a high-impact product surface. Keep harness differences narrow and runtime-derived. Reserve future team/user scope without prematurely building it.**
---
Appendix A — V1 → V2 disposition matrix
V1 section	Final disposition
§1–5	retained
§6.4 / old Phase 5 runtime fetch	replaced by bundled static instructions
§7	compliance ladder added
§10	Core reduced and generated
§11	legacy alias monorepo-only
§12	retained content + intake-first + bundled static
§14–16	simplified + managedBy + stable/canary + card
§17–18	deferred
§19	applicability moved onto immutable revision
§20	GuidanceBinding deferred
§21–23	future two-axis precedence; conflicts deferred
§24	15 guides consolidated to 10
§25–28	retained narrow harness principle + runtime identity + expiring known issues
§29	Skills deferred behind tool/resource path and spike
§30	two universal tools
§31–33	retained + cards/deltas/de-dupe
§34	renamed GuidanceExposure; aggregate events only
§35	precise cache rules
§36	LKG + bundled mandatory cards
§37–48	retained, sequenced after cutover
§49–56	expanded init/doctor/drift/fleet design
§57–63	retained future direction
§64–67	retained + regression/contract CI/description budget
§68–69	retained + baseline/non-inferiority
§70–72	retained with seed/Console ownership
§73	remapped to 10 guides
§74	retained canonical vocabulary
§75	retained backward compatibility intent
§76–77	retained + canary/digest/trust details
§78	tighter Core/card budgets
§79	retained through reference artifacts
§80	retained enforcement categories
§81	retained re-resolution boundaries
§82	replaced with parallel tracks
§83	retained + shadow/evals/non-inferiority
§84	replaced by consolidated acceptance criteria
§85	replaced by consolidated review questions
§86–89	retained intent/reference context
---
Appendix B — Explicitly deferred items
The following are deliberately not part of this release:
```text
organization-authored rules
team-authored rules
project/repository/user authoring
GuidanceBinding
full conflict engine
Storage-backed skill bundles
arbitrary resource directories
executable uploaded scripts
mandatory MCP Skills dependency
customer-facing upload marketplace/library
cross-team approval workflow
```
The schema and architectural decisions should permit these later without forcing them now.
---
Appendix C — V1 source preserved verbatim for traceability
Everything below this heading is the original V1 plan, preserved verbatim so the V2 consolidation cannot accidentally discard a requirement or rationale. It is not independently authoritative where it conflicts with the consolidated V2 plan above.
---
876 Projects MCP Guidance, Rules & Skills Restructure — Detailed Implementation Plan
Status: Proposed V1 implementation plan for external V2 review  
Date: 2026-10-14  
Primary systems: 876 Projects, `@876/projects-mcp`, `@876/agent-runtime`, Projects API, 876 Console  
Primary objective: Restructure 876 Projects agent guidance so mandatory tracking/Live requirements remain unavoidable while detailed workflow knowledge is progressively disclosed from the MCP server instead of permanently loaded from large repository rule files.
---
1. Executive Summary
876 Projects has evolved from a system used primarily inside the 876 monorepo into an agent-control and software-work platform that eventually needs to work for external organizations, repositories, teams, developers, and large fleets of AI agents.
The current internal repository works because it contains increasingly detailed local instructions:
```text
AGENTS.md
CLAUDE.md
        ↓
.agents/rules/876-projects-mcp.md
        ↓
.claude/rules/876-projects-mcp.md (symlink)
        ↓
generated MCP server instructions
```
This was a practical way to develop Projects while its workflows were still changing.
It is not the ideal long-term customer architecture.
A customer adopting 876 Projects should not have to copy the full Projects operating manual into every repository, nor should every agent load guidance for orchestration, recovery, planning, delegation, verification, Live presence, documentation, GitHub reconciliation, and every supported harness when only a small subset applies to the current task.
The target model is:
```text
SMALL LOCAL MANDATORY CONTRACT
        +
SMALL MCP SERVER-WIDE CONTRACT
        +
SERVER-HOSTED VERSIONED GUIDANCE
        +
PROGRESSIVE / ON-DEMAND SKILLS
        +
TOOL-LEVEL SELF-DESCRIPTION AND ENFORCEMENT
```
The critical invariant does not change:
> 876 Projects tracking and verified Live presence remain mandatory for authorized repository work and for every actual root and worker execution.
What changes is how the rest of the instructions are distributed.
The intended lifecycle becomes:
```text
Repository opens
      ↓
AGENTS.md / CLAUDE.md exposes mandatory Projects + Live invariant
      ↓
small local 876 Projects Core Contract
      ↓
Projects MCP connects
      ↓
server instructions reinforce mandatory invariant
      ↓
projects_intake / guidance_resolve determines actual work shape
      ↓
only relevant server-hosted guides/skills are loaded
      ↓
execution begins with correct Projects tracking + Live presence
      ↓
additional guidance is loaded if topology/lifecycle changes
```
Examples:
```text
Direct solo implementation
  → Core + Direct Implementation + Live + Tasks + harness overlay

Planning only
  → Core + Planning

PR review
  → Core + Review/Verification + Development Links

Orchestrated work
  → Core + Orchestration + Delegation + Live + Reconciliation

Crash/takeover
  → Core + Resume/Takeover + Live Recovery
```
The repository should no longer carry every Projects workflow document.
The Projects platform becomes the canonical source.
---
2. Why This Change Is Needed
The current model has several growing problems.
2.1 Context overload
Today the repository tells agents to read the complete Projects guide before substantive work.
That guide now covers far more than every individual execution needs.
A solo implementation does not need the complete orchestration manual.
A planning-only session does not need Run-completion rules.
A delegated worker does not need all root-orchestrator capabilities.
A PR reviewer does not need the entire intake, delegation, and software-entity guide.
As Projects grows, requiring every agent to load the entire manual will consume increasingly large amounts of useful context.
---
2.2 Updating guidance currently means updating repositories
The canonical policy currently lives in:
```text
.agents/rules/876-projects-mcp.md
```
and `.claude/rules/876-projects-mcp.md` points to it.
That works for the 876 monorepo.
It does not scale to:
```text
100 customer repositories
1,000 repositories
many developer machines
cloud coding environments
hundreds of delegated agents
multiple harnesses
```
Projects product guidance should be centrally updateable without requiring commits across every customer's repository.
---
2.3 Customers need a clear setup experience
Today the setup evolved organically inside the source repository.
An external customer needs a deliberate onboarding path:
```text
Connect Projects
→ install/reconcile MCP
→ add tiny mandatory repository contract
→ verify harness activation
→ verify Projects auth
→ verify Live capability
→ work
```
They should not need to understand the history of `.agents/rules/`.
---
2.4 Harnesses have different native capabilities
Examples already present in the codebase include:
Codex native session presence.
Muse native session presence.
OpenCode native `todo.updated` task integration.
OpenCode interactive Live presence is being redesigned around a native/plugin lifecycle observer.
Claude has documented task lists but no currently trusted independent task-file schema in Projects.
Cline's checklist representation does not currently provide a trusted stable identity source for native synchronization.
Different harnesses have different MCP reload/restart behavior.
Those differences are real.
They should not be scattered through the universal Projects rules.
---
2.5 Some current “agent mistakes” are actually product defects
Recent OpenCode sessions exposed several cases where agents have to learn server behavior by failed calls.
Examples include:
`issue_development_links` response/schema mismatch.
opaque Run state transitions;
confusing `runs_complete` versus `runs_update` cancellation behavior;
misleading `issue_plan_upsert` exactly-one validation message;
`development_work_prepare` not making its single-`implementNow` constraint obvious enough;
old strict tracking Runs that can become impossible to close without fabricating historical evidence;
delegated worker auth still needing real bearer transport;
unsupported native Live presence for OpenCode;
known-red baseline tests adding verification noise.
These should be fixed in the product.
They must not merely become larger documentation files.
---
3. External Standards / Patterns This Plan Uses
This design deliberately aligns with current MCP and agent patterns instead of inventing an 876-only distribution mechanism.
3.1 MCP server instructions
Modern MCP servers can provide server-wide `instructions`.
These are appropriate for rules that apply across the server's tools.
They should remain concise and put the most important requirements first.
876 should use this for:
```text
Projects tracking mandatory
Live presence mandatory
perform intake
load required guidance
never fabricate tracking/presence
respect authorization
```
It should not hold the entire Projects manual.
Reference:
```text
https://developers.openai.com/plugins/build/mcp-server
```
---
3.2 MCP Resources
MCP Resources provide a standard way to serve content to clients without embedding that content in every system prompt.
876 guidance can therefore be represented as resources.
Reference:
```text
https://developers.openai.com/plugins/concepts/mcp-server
```
---
3.3 MCP Skills extension
The MCP Skills extension (`io.modelcontextprotocol/skills`) allows an MCP server to publish Agent Skills beside tools, resources, and prompts.
It exists specifically for workflow instructions too large to keep in server instructions.
The extension defines:
```text
skills/list
skills/get
resources/read
optional resources/directory/read
```
and skills use standard Agent Skills `SKILL.md` structures.
Reference:
```text
https://skills.extensions.modelcontextprotocol.io/
https://skills.extensions.modelcontextprotocol.io/specification/stable/skills
```
This is a strong fit for Projects workflow guidance.
---
3.4 Progressive disclosure in agent harnesses
OpenCode, for example, advertises skill names/descriptions and loads full skill content only when requested.
Its current skill discovery supports project/global:
```text
.opencode/skills/
.claude/skills/
.agents/skills/
```
This demonstrates the desired model:
```text
discover small metadata
→ load full instructions only when relevant
```
Reference:
```text
https://docs.opencode.ai/docs/skills/
```
876 should provide the same concept server-side rather than requiring all skills to exist in every repository.
---
4. Current Repository Architecture — What Exists Today
This section intentionally documents the current behavior in detail so an external reviewer can understand what is being replaced.
---
4.1 `AGENTS.md`
Current `AGENTS.md` applies to every coding harness in the repository.
It contains a prominent section:
```text
Mandatory 876 Projects tracking and Live presence
```
The current invariant is:
> 876 Projects tracking and verified Live presence are required for every repository task and every actual root and worker execution.
It currently requires agents to:
never skip Projects or wait for the user to request it;
read the complete Projects guide before every task;
follow Projects intake;
record documentation;
establish execution identity;
verify an observed Live lease;
reconcile progress;
handle delegation;
submit reporting;
perform completion;
follow non-blocking recovery;
treat crash/resume/takeover as fresh Live verification boundaries;
maintain an actionable todo list;
synchronize implementation Tasks through Projects;
use stable, concrete task titles rather than ordinal placeholders.
It also points to general repository rules such as:
```text
harness-tools.md
ai-code-quality.md
git.md
deployment.md
execution-autonomy.md
cli.md
```
Projects restructuring must not accidentally remove general repository rules that are unrelated to Projects.
---
4.2 `CLAUDE.md`
`CLAUDE.md` mirrors the same general repository guidance but points to `.claude/rules/...`.
The repository currently requires `AGENTS.md` and `CLAUDE.md` to remain semantically equivalent.
This should continue for the Projects mandatory bootstrap block.
The detailed Projects manual should no longer need to be duplicated or fully loaded through either file.
---
4.3 Canonical Projects rule file
Current canonical file:
```text
.agents/rules/876-projects-mcp.md
```
Claude path:
```text
.claude/rules/876-projects-mcp.md
```
is intended to point at the same canonical policy.
The file currently serves two jobs at once.
Job A — compact runtime contract
Everything before:
```html
<!-- detailed-guide -->
```
is the compact runtime section.
Job B — complete Projects operating guide
Everything after that marker is the long-form agent guide.
This dual-purpose file is the main piece being restructured.
---
4.4 Current generated MCP instructions
Current script:
```text
apps/projects-mcp/scripts/sync-instructions.mjs
```
reads:
```text
.agents/rules/876-projects-mcp.md
```
splits it at:
```html
<!-- detailed-guide -->
```
and generates:
```text
apps/projects-mcp/src/instructions.ts
```
from the compact first half.
The runtime section currently has a hard limit:
```text
450 words
```
The generated MCP instructions are then combined with:
```text
agent vocabulary
software vocabulary
document writing guidance
```
by:
```text
apps/projects-mcp/src/vocabulary-instructions.ts
```
This existing split is valuable.
The restructure should preserve the idea of:
```text
small mandatory runtime guidance
+
separate larger detailed guidance
```
but the detailed guidance moves server-side.
---
4.5 Current Projects MCP bootstrap
Current repository guidance tells agents not to manually edit harness MCP configuration.
Instead, the trusted 876 runtime owns MCP registration.
Current commands:
```bash
876 mcp discover
876 mcp doctor
876 mcp sync
876 mcp ensure <harness>
```
Current supported ensure targets are:
```text
claude
codex
opencode
cline
gemini
```
The runtime is responsible for:
discovering installed harnesses;
inspecting registrations;
validating harness config schema;
preserving unrelated MCP entries;
backing up before writes;
refusing unsafe writes;
supporting dry-run;
reconciling the canonical Projects MCP registration.
This remains the correct foundation.
---
5. Current Projects Rule — Functional Inventory
The following is the behavioral content currently contained in the Projects guide.
The restructure MUST preserve these semantics unless an intentional V2 change replaces them.
This section is intentionally detailed for the external reviewer.
---
5.1 Mandatory Projects tracking
Current rule:
```text
Every authorized repository task belongs in Projects.
```
It applies to:
implementation;
documentation;
exploration;
explicit planning;
reviews;
CI investigation;
fixes;
verification;
PR updates;
root agents;
solo agents;
orchestrators;
delegated workers.
Ordinary conversation/speculation does not create records until actual planning/investigation/action is authorized.
---
5.2 Mandatory Live presence
Every actual root and worker execution must have:
```text
its own Projects Execution
+
its own verified observed Live lease
```
Projects explicitly rejects the idea that any of these prove Live:
```text
Execution.status = running
session registered
Run implementing
recent activity
MCP server connected
presence companion attached
another Execution is Live
```
The exact Execution must appear in the Live projection with a fresh adapter-observed lease.
---
5.3 Live verification boundaries
Agents currently verify Live:
at startup;
before substantive work;
at meaningful work boundaries;
during long-running verification/checks;
before progress/status replies;
before handoff;
after crash;
after manual resume;
after continuation;
after takeover.
Resume/takeover requires both:
```text
a new observed lease
+
a later renewal with an increased leaseObservedAt
```
when work is actively continuing.
---
5.4 Idle is not Live
A native session waiting for user input should stop renewing.
Its lease expires.
That does not mean:
```text
Execution failed
Run failed
work completed
```
When actual work resumes, Live presence resumes.
An open Run must never keep an idle agent artificially Live.
---
5.5 No synthetic presence
Current guidance forbids:
borrowing another process;
watching an unrelated PID;
starting fake sleeping holders;
model-generated heartbeat spam;
detached processes used only to stay Live;
borrowing another Execution's lease.
Presence must be independently observable.
---
5.6 Intake before substantive implementation
Current implementation intake path is conceptually:
```text
development_work_prepare
        ↓
development_session_start
        ↓
Run
        ↓
Execution
        ↓
Execution running
        ↓
Tasks synchronized
        ↓
Presence adapter
        ↓
observed lease
```
`development_work_prepare` currently allows exactly one Issue with:
```text
implementNow: true
```
per call.
---
5.7 Bounded discovery
Agents should not perform an exhaustive workspace search at intake.
Current guidance asks for:
```text
one focused Issue lookup
+
inspection of plausible matches
```
IDs returned by intake should be cached/reused rather than rediscovered repeatedly.
---
5.8 Reuse existing records
Projects should reuse appropriate existing:
Projects;
Issues;
Milestones;
Runs;
Plans;
sessions/executions where identity permits.
It should not create duplicate records merely because a new conversation turn begins.
---
5.9 Planning versus implementation
Current distinction:
Planning / approved investigation
Creates or reuses:
```text
Issue
Plan / Capture where applicable
```
but does not manufacture an implementation Run merely for visibility.
Implementation
Uses an implementation Run and Execution.
Planning alone does not authorize implementation.
---
5.10 Project vocabulary
Current Projects vocabulary includes:
```text
Software Entity
Goal
Milestone
Issue
Plan
Run
Step
Execution
Report
Verification
Cycle
```
Current meanings:
```text
Software Entity → what the application/system is
Goal            → substantial work hierarchy
Milestone       → observable result
Issue           → coherent change
Plan            → intended work
Run             → implementation attempt
Step            → actual stage inside a Run
Execution       → agent participation
Report          → what an Execution did
Verification    → evidence
Cycle           → time box / scheduling
```
Projects should not create Milestones from arbitrary plan headings, waves, agent assignments, or sequencing labels.
---
5.11 Plans and revisions
Non-trivial Issues should have a current Plan.
Plans use revision history.
Changing intent should revise the same logical Plan.
“Superseded” should mean replaced by another Plan, not merely edited.
Agents should not fabricate missing evidence to satisfy completion.
---
5.12 Execution identity
Each real runtime Execution should record actual identity where available:
harness;
provider;
model;
raw model identifier;
reasoning level;
native external session ID.
Agents must not copy identity from:
parent;
child;
previous Run;
provider default;
another execution.
Unknown identity remains unknown.
A genuine model/harness identity change is not silently written onto an already-bound Execution.
---
5.13 Multiple assignments in one native session
A native harness session is a runtime container.
It is not the unit of project work.
One native session can work on multiple assignments sequentially.
Each independent assignment still belongs under the correct:
```text
Issue
Run where applicable
Execution
Task list
```
The previous assignment should be finished or truthfully handed off before an unrelated assignment becomes active.
---
5.14 Tasks and native todos
Actionable work must exist before substantive implementation.
Preferred:
```text
native harness todo/checklist
```
Fallback:
```text
Projects Tasks
```
For implementation Runs, native todo snapshots should be synchronized through:
```text
run_tasks_sync
```
and read back through:
```text
run_tasks_list
```
Task names should describe concrete action/results.
Avoid generic:
```text
Pass 1
Phase 2
Step 3
```
unless such terms genuinely describe the user's domain.
---
5.15 Tasks versus Steps
Current rule distinguishes:
```text
Task
```
from:
```text
Step
```
Tasks represent actionable work.
Steps represent meaningful stages of the Run.
Multiple Steps do not automatically imply delegation.
Umbrella Tasks/Steps should be split or reconciled as actual work changes stages.
---
5.16 Native task support differs by harness
Current Projects MCP README records these differences.
Codex
Current observer exposes native turn lifecycle.
It does not treat turn IDs as stable checklist IDs.
Current Projects task synchronization remains MCP-driven.
Muse
Current observer exposes session/task lifecycle.
Runtime task IDs describe execution lifecycle rather than user todo rows.
Current task synchronization remains MCP-driven.
OpenCode
A native:
```text
todo.updated
```
event is available.
Current implementation can use safe fields such as:
```text
sessionID
todo.id
todo.content
todo.status
```
with other data ignored.
Claude
Shared task lists exist, but Projects does not currently assume an independent private filesystem schema.
Task sync remains MCP-driven unless a stable external contract is verified.
Cline
Checklist text does not currently establish stable row identity sufficient for safe automatic synchronization.
Task sync remains MCP-driven.
This is precisely the type of detail that should move into harness-specific guidance.
---
5.17 Native Live presence differs by harness
Current native interactive presence companions support:
```text
Codex
Muse
```
They observe local native lifecycle information and renew leases while the native runtime is actually working.
OpenCode currently requires a proper interactive presence integration and should move to the planned plugin/session-status bridge rather than arbitrary process wrappers.
One-shot harness commands can use process presence when the wrapper owns the process Execution.
---
5.18 Process presence
For real one-shot commands, Projects can wrap the actual command.
The process wrapper can:
register a process Execution when it owns the launch;
maintain presence while the child process is alive;
finish the process Execution based on the child result.
After PR #832, the wrapper may only finish an Execution that the wrapper registered itself.
A child check must not terminate a pre-existing interactive root merely because Projects lineage variables were present.
Further hardening is still required so arbitrary child commands do not falsely prove an interactive root's Live presence.
---
5.19 Resume versus continuation/takeover
Current decision:
Same native runtime identity
Reuse eligible nonterminal Execution.
New native session or changed identity
Create a new Execution attached to the same valid nonterminal Run where appropriate.
Do not overwrite predecessor runtime identity.
Continuation lineage should be recorded honestly.
A replacement Execution is not automatically a delegated child unless a real delegation relationship exists.
---
5.20 Delegation
Before dispatch:
root exists;
root Live is verified;
Brief is recorded;
child lineage is created using supported execution/delegation tooling;
the worker receives actual assignment IDs.
Worker identity must be its own.
Never create fake running workers simply because dispatch was planned.
---
5.21 Required Brief content
Current Brief contract expects:
objective;
acceptance criteria;
bounded scope;
allowed paths;
forbidden paths;
relevant read-first guidance;
source files/dependencies;
Project;
Issue;
Run if applicable;
Brief ID;
assigned Step;
parent execution where genuinely delegated;
expected harness/model if specified;
actual identity reporting requirements;
allowed capabilities;
whether further delegation is permitted;
expected output/reporting destinations;
verification expectations;
development-link expectations.
This should become an orchestration/delegation skill rather than universal context.
---
5.22 Worker/orchestrator authority
Current conceptual split:
Workers report their own:
execution state;
Tasks where permitted;
verification;
Reports;
assigned development links.
Orchestrators govern shared higher-level lifecycle such as:
Issues;
Runs;
Milestones;
integration;
final reconciliation;
completion.
The future delegated bearer transport must enforce this server-side.
---
5.23 Verification
Verification is structured evidence.
When implementation moves to verification:
```text
Run → verifying
```
and the active verification stage/task should reflect what is actually running.
Checks such as:
unit tests;
integration tests;
typecheck;
lint;
builds;
review;
remain active work and should retain correct Live presence while they are truly executing.
---
5.24 Reports
Executions should produce Reports describing what they actually completed.
Reports are particularly important for delegated workers and handoffs.
Reports are not substitutes for server lifecycle state.
---
5.25 Completion order
Current root completion principle:
```text
finish child Executions
        ↓
reconcile Tasks / Steps / Verification / Reports / links
        ↓
runs_complete(... finalizingExecutionId = active root)
        ↓
mark root Execution completed
        ↓
presence companion stops
```
A completed assistant response is not equivalent to Run completion.
---
5.26 GitHub/development links
Projects is the work system of record.
GitHub may contain repository-facing Issues and development artifacts.
Current guidance uses:
```text
Fixes #...
```
only when a GitHub issue is fully resolved and:
```text
Refs #...
```
for partial/reference relationships.
Projects development links cover:
branch;
pull request;
commit;
deploy.
The planned reconciliation architecture will make manual GitHub merges update Projects automatically.
---
5.27 Progressive software understanding
Projects is being expanded beyond issue tracking.
Software Entities and related documentation represent knowledge about what the system is and how it works.
Agents should check supported planning/software capabilities before inventing unsupported entity records.
This content belongs in a documentation/software-understanding guide rather than the always-loaded Core Contract.
---
5.28 Capture / transcript boundaries
Current Projects architecture explicitly avoids using model-facing MCP calls to upload private prompts, reasoning, transcript bodies, or tool payloads.
Out-of-band capture is policy-controlled.
Harness presence should use lifecycle metadata, not private content.
This privacy rule remains important and should exist in the relevant Core/Presence guidance.
---
5.29 Mandatory recovery without blocking authorized work
Current rule deliberately separates:
```text
tracking requirement
```
from:
```text
execution blocking
```
Tracking must be attempted before substantive work.
If Projects temporarily fails, authorized engineering can continue while the agent actively repairs/reconciles tracking.
Known facts can currently be written to:
```text
.876/pending-tracking/
```
as local crash/outage evidence.
This local mechanism is not intended to be the final durable reconciliation solution.
The planned reconciliation outbox should supersede it as the reliable server-side obligation system.
---
5.30 Tracking failure does not authorize fabrication
Agents must never:
invent IDs;
invent verification;
invent a plan that did not exist historically merely to close a stale record;
invent Live leases;
bypass authorization;
mark work complete merely to repair UI state.
---
6. Current Architecture Problems to Correct During This Work
---
6.1 `876-projects-mcp.md` name is now misleading
The file is no longer merely about “the MCP.”
It defines Projects behavior.
Recommended canonical name:
```text
.agents/rules/876-projects.md
```
Compatibility alias:
```text
.agents/rules/876-projects-mcp.md
```
should remain temporarily as a symlink or small redirect file.
Claude mirror:
```text
.claude/rules/876-projects.md
```
should point to the same canonical local Core Contract.
---
6.2 The full guide is too large to load universally
The detailed guide should move to server-hosted versioned artifacts.
The repository keeps only the mandatory bootstrap/Core Contract.
---
6.3 Local repository content is currently the authoritative source
This reverses in the target architecture.
Target:
```text
Projects API / Guidance Registry
        = canonical detailed guidance
```
Repository:
```text
small bootstrap + outage-safe Core Contract
```
MCP package:
```text
small bundled fallback contract
```
---
6.4 Server instructions are currently build-generated from a repo file
This is useful for a fallback but should no longer be the only source.
New behavior:
```text
load published System Core runtime instructions
        ↓
if Projects guidance service unavailable
        ↓
use bundled fallback instructions
```
The bundled fallback remains intentionally small and conservative.
---
7. Target Guidance Architecture
The target consists of six layers.
```text
Layer 0 — Tool correctness and server enforcement
Layer 1 — Repository bootstrap block
Layer 2 — Local Projects Core Contract
Layer 3 — MCP server instructions
Layer 4 — Server-hosted Projects guidance/skills
Layer 5 — Dynamic organization/team/project/user guidance (future)
```
---
8. Layer 0 — Tool Correctness Comes Before Documentation
876 must adopt the rule:
> If the server can know the answer deterministically, encode it in the tool/schema/result instead of making an agent memorize it from a skill.
Examples:
```text
Allowed state transition
→ return it from the Run

Missing required field
→ precise validation error

Exactly-one constraint
→ schema/error describes exactly one

Development link response fields
→ output schema matches server object

Capability unavailable
→ machine-readable capability state
```
Skills explain workflow and intent.
They do not compensate for broken contracts.
---
9. Layer 1 — Repository Bootstrap Block
Both:
```text
AGENTS.md
CLAUDE.md
```
retain a small mandatory 876 Projects section.
This is intentionally duplicated because it must be visible before an agent has decided whether to use Projects.
Recommended target content:
```markdown
## Mandatory 876 Projects tracking and Live presence

876 Projects tracking and verified Live presence are REQUIRED for authorized
repository work and for every actual root and worker execution.

Before substantive work:

1. Read `.agents/rules/876-projects.md`.
2. Connect to the configured 876 Projects MCP.
3. Perform Projects intake.
4. Load every Projects guide marked required for the current assignment.
5. Establish the real execution identity, actionable todo/task list, and
   verified observed Live lease.

Registration, running status, Recent activity, or another execution's lease do
not prove Live presence.

Never fabricate Projects records, verification, or presence. If tracking
temporarily fails, follow Projects recovery/reconciliation guidance while
continuing only already-authorized work.
```
`CLAUDE.md` may reference:
```text
.claude/rules/876-projects.md
```
if desired, but both paths should resolve to the same canonical content.
---
10. Layer 2 — Local Projects Core Contract
New canonical file:
```text
.agents/rules/876-projects.md
```
This file should be short enough to load every time.
Target size:
```text
~700–1,200 words maximum
```
not the current multi-section full operating manual.
It contains only universal, safety/compliance-level rules.
Recommended sections:
```text
1. Projects + Live are mandatory
2. Authorization boundary
3. Perform Projects intake
4. Load server-required guidance
5. Real execution identity
6. Actionable Tasks/todos
7. Observed Live lease requirement
8. No fabricated state
9. Non-blocking tracking recovery
10. Truthful completion/handoff
```
It should not contain:
full Run transition documentation;
orchestration Brief field lists;
detailed GitHub link guidance;
native adapter commands;
every harness difference;
all planning vocabulary;
full resume algorithm;
transcript capture implementation details;
detailed software entity guidance.
Those move server-side.
---
11. Compatibility Paths
During migration:
```text
.agents/rules/876-projects-mcp.md
```
becomes a compatibility link to:
```text
.agents/rules/876-projects.md
```
Likewise:
```text
.claude/rules/876-projects-mcp.md
```
continues working.
Do not break:
old Brief references;
existing agent sessions;
external bookmarks;
old plans.
Eventually the old filename can be deprecated, but not in the initial restructure.
---
12. Layer 3 — MCP Server Instructions
Server instructions must remain concise.
Target:
```text
150–300 words
```
Keep current hard ceiling:
```text
<= 450 words
```
Recommended content:
```text
876 Projects tracking and verified Live presence are mandatory for authorized
repository work. Before substantive work, perform Projects intake and load every
guidance item returned as required for the current assignment.

Every real root and worker uses its own Execution and must prove Live with an
observed adapter lease. Registration or running status does not prove presence.

Maintain actionable Tasks/todos, report real harness/model identity, preserve
authorization, and never fabricate tracking, verification, or Live state.

Workers report their own execution evidence; orchestrators govern shared work
lifecycle. If Projects temporarily degrades, preserve a reconciliation
obligation and continue only already-authorized work.
```
This is the server-wide contract.
No giant manual.
---
13. Layer 4 — Server-Hosted Guidance Registry
Create a first-class Projects guidance subsystem.
Canonical detailed Projects guidance lives here.
It is centrally manageable.
It is versioned.
It is retrievable through MCP.
It can later support customer-authored content.
---
14. Guidance Artifact Model
Use one generalized model so the system does not need separate tables for every future content type.
Suggested conceptual type:
```ts
type GuidanceKind =
  | 'core'
  | 'rule'
  | 'guide'
  | 'skill'
  | 'harness-guide'
  | 'tool-guide'
  | 'template'
  | 'reference'

type GuidanceEnforcement =
  | 'mandatory'
  | 'recommended'
  | 'optional'

type GuidanceStatus =
  | 'draft'
  | 'published'
  | 'retired'

type GuidanceScopeType =
  | 'system'
  | 'organization'
  | 'team'
  | 'project'
  | 'repository'
  | 'user'
```
---
15. Proposed Database Model
Names are illustrative.
`GuidanceArtifact`
```ts
type GuidanceArtifact = {
  id: string                 // gdnc_...
  slug: string               // projects-live-presence
  name: string
  description: string

  kind: GuidanceKind

  ownerType:
    | 'system'
    | 'organization'
    | 'user'

  ownerId?: string

  scopeType: GuidanceScopeType
  scopeId?: string

  enforcement: GuidanceEnforcement

  status: GuidanceStatus

  category?: string

  currentPublishedRevisionId?: string
  currentDraftRevisionId?: string

  createdByUserId?: string
  createdAt: number
  updatedAt: number
}
```
---
16. Immutable Guidance Revisions
Do not overwrite published guidance in place.
Use immutable revisions.
```ts
type GuidanceRevision = {
  id: string                 // gdncrv_...
  guidanceId: string

  revision: number

  format:
    | 'markdown'
    | 'skill-bundle'

  title?: string

  bodyMarkdown?: string

  storageManifestId?: string

  checksum: string           // sha256

  createdByUserId?: string

  source:
    | 'console'
    | 'seed'
    | 'migration'
    | 'api'
    | 'user-upload'

  changeSummary?: string

  createdAt: number
  publishedAt?: number
}
```
Publishing changes:
```text
draft revision
→ validation
→ publish
→ immutable published revision
→ artifact currentPublishedRevisionId updated
```
Rollback publishes a prior revision as the current pointer rather than mutating history.
---
17. Guidance Resource Files
Skills can contain more than `SKILL.md`.
Example:
```text
projects-orchestration/
├── SKILL.md
├── references/
│   ├── brief-fields.md
│   └── delegation-lifecycle.md
├── templates/
│   └── worker-brief.md
└── examples/
    └── fanout-example.md
```
Use:
```text
GuidanceResource
```
metadata.
```ts
type GuidanceResource = {
  id: string
  revisionId: string

  path: string
  mimeType: string

  storageKey?: string
  inlineText?: string

  size: number
  checksum: string
}
```
---
18. Where Content Is Stored
Use a hybrid approach.
Small markdown content
Store inline with the immutable revision.
Examples:
```text
Core contract
simple guides
tool notes
harness notes
```
Skill bundle files / assets
Store immutable files through 876 Storage.
Projects API owns metadata and authorization.
Storage owns bytes.
Do not expose raw Storage internals to agents.
The Projects API should return content through authorized Projects resources.
This supports future:
```text
templates
reference docs
example JSON
images if ever needed
scripts where safe
```
without making the Projects relational DB a blob store.
---
19. Applicability / Targeting Model
A guidance item needs structured applicability.
Suggested:
```ts
type GuidanceApplicability = {
  workIntents?: (
    | 'planning'
    | 'implementation'
    | 'review'
    | 'verification'
    | 'investigation'
    | 'documentation'
    | 'reconciliation'
  )[]

  executionPatterns?: (
    | 'direct'
    | 'orchestrated'
    | 'parallel'
    | 'continued'
    | 'mixed'
  )[]

  roles?: (
    | 'root'
    | 'worker'
    | 'orchestrator'
    | 'reviewer'
  )[]

  harnessKeys?: string[]

  lifecycleStates?: string[]

  capabilities?: string[]

  tools?: string[]
}
```
Do not put arbitrary executable code into applicability rules.
Use a limited declarative resolver.
---
20. Guidance Assignment / Binding
Separate artifact content from where it applies.
```ts
type GuidanceBinding = {
  id: string

  guidanceId: string

  scopeType: GuidanceScopeType
  scopeId?: string

  enforcement: GuidanceEnforcement

  applicability: GuidanceApplicability

  priority: number

  enabled: boolean

  createdAt: number
  updatedAt: number
}
```
This enables future reuse:
```text
same team rule
→ applied to 15 projects
```
without duplicating content.
---
21. Scope Hierarchy — Build for the Future Now
The first implementation only needs:
```text
system
```
guidance.
But the schema should reserve:
```text
organization
team
project
repository
user
```
so future syncing does not require redesign.
Future examples:
```text
User global:
"Always use pnpm"

Organization:
"All production DB changes require migration review"

Team:
"Frontend team uses this accessibility checklist"

Project:
"Project A requires Storybook checks"

Repository:
"Monorepo X has a special test command"

User:
"My personal coding preferences"
```
---
22. Precedence Rules
Do not use vague “last one wins.”
Define precedence explicitly.
Recommended order:
```text
System mandatory policy
        ↓ cannot be weakened
Organization mandatory policy
        ↓
Team mandatory policy
        ↓
Project mandatory policy
        ↓
Repository mandatory policy
        ↓
User preference
        ↓
Recommended/optional guidance
```
A lower-level rule may be more restrictive.
It may not disable a mandatory system safety/compliance invariant.
For example:
```text
User rule:
"Do not use Live View"
```
must not override:
```text
System:
"Verified Live presence is mandatory"
```
---
23. Guidance Conflict Model
Return conflicts rather than silently resolving ambiguous mandatory rules.
Example:
```ts
type GuidanceConflict = {
  leftGuidanceId: string
  rightGuidanceId: string
  reason: string
  resolution:
    | 'higher-priority'
    | 'system-protected'
    | 'requires-user-review'
}
```
This becomes particularly important once organizations upload their own rules.
---
24. Initial System Guidance Catalog
The initial catalog should be deliberate and reasonably small.
---
24.1 `projects-core`
Enforcement: mandatory  
Always loaded: yes
Contains:
Projects required;
Live required;
authorization boundaries;
no fabrication;
truthful identity;
task requirement;
progressive guidance loading;
recovery obligation;
truthful handoff.
This is also represented by the local Core Contract and server fallback.
---
24.2 `projects-direct-implementation`
Use for:
```text
executionPattern = direct
implementation
```
Contains:
bounded discovery;
`development_work_prepare`;
session;
Run;
Execution;
Tasks;
Plan;
Step;
implementation progress;
verification;
completion.
---
24.3 `projects-planning`
Use for:
```text
planning
approved investigation
```
Contains:
Issue/Capture/Plan;
no artificial implementation Run;
Plan revisions;
planning authorization boundary;
Software Entity capability check;
Milestone/Goal semantics.
---
24.4 `projects-review-verification`
Use for:
```text
PR review
code review
CI investigation
verification
```
Contains:
review Issue linkage;
structured Verification;
evidence;
findings;
verification stage transitions;
when fixes require a new/resumed implementation Run.
---
24.5 `projects-live-presence`
Contains:
definition of Live;
observed lease;
idle behavior;
verification boundaries;
no synthetic heartbeats;
process vs session presence;
lease failure diagnostics;
recovery.
This can be mandatory for any active implementation/review execution.
---
24.6 `projects-tasks-todos`
Contains:
native todo preference;
task synchronization;
stable external IDs;
when to add Tasks;
when to split Tasks;
when to mark complete;
Task versus Step;
verification Tasks;
task snapshot readback.
This directly addresses the recurring confusion observed in current use.
---
24.7 `projects-run-lifecycle`
Contains workflow explanation for:
```text
proposed
planning
ready
implementing
blocked
verifying
completed
canceled
```
However, the valid transition set must also be returned by the server.
The skill teaches semantics.
The API enforces validity.
---
24.8 `projects-orchestration`
Use when:
```text
executionPattern = orchestrated | parallel | mixed
```
Contains:
root responsibility;
integration;
worker fan-out;
child lifecycle;
reconciliation;
acceptance boundaries.
---
24.9 `projects-delegated-worker`
Use for workers.
Contains:
fetch Brief;
assigned scope;
own execution;
own Live;
own Tasks;
Reports;
Verification;
what shared objects workers must not mutate.
---
24.10 `projects-briefs-delegation`
Contains:
required Brief fields;
parent/child lineage;
capabilities;
allowed/forbidden scope;
further delegation;
model/harness requirements;
reporting destination.
---
24.11 `projects-resume-takeover`
Contains:
resume versus takeover decision;
native identity;
reuse versus replacement Execution;
preserve Tasks/Steps;
lease renewal proof;
continuation reporting;
predecessor handling.
---
24.12 `projects-reconciliation`
Contains:
non-blocking tracking degradation;
reconciliation obligations;
durable server outbox;
local pending evidence fallback;
manual GitHub merge reconciliation;
drift repair.
---
24.13 `projects-development-links`
Contains:
branches;
commits;
PRs;
deployments;
GitHub Issue `Fixes` versus `Refs`;
merge reconciliation.
---
24.14 `projects-software-understanding`
Contains:
Software Entities;
Goals;
Milestones;
Issue/Plan/Run vocabulary;
documentation knowledge;
progressive application understanding;
capability checks.
---
24.15 `projects-completion-handoff`
Contains:
reconcile Tasks/Steps;
Reports;
Verification;
links;
child completion;
`runs_complete`;
root finalization;
presence shutdown;
unresolved tracking gaps.
---
25. Harness-Specific Guidance — Yes, But Keep It Narrow
Harness-specific guidance is a good idea only for behavior genuinely specific to that harness.
Do not create separate copies of universal Projects rules.
A harness guide should answer questions like:
```text
How is native session ID discovered?
Does this harness hot-reload MCP config?
What native todo source is trusted?
What presence adapter exists?
Does first-time setup require restart?
How does the runtime launch delegated workers?
```
It should not restate:
```text
what a Run means
how Plans work
what verification means
```
---
26. Harness Guidance Model
Use ordinary guidance artifacts with:
```text
kind = harness-guide
applicability.harnessKeys = [...]
```
No special parallel storage system is required.
Suggested metadata:
```ts
type HarnessGuidanceMetadata = {
  harnessKey: string

  supportTier:
    | 'full'
    | 'tracking-plus-process-presence'
    | 'experimental'

  mcpSetup: boolean
  hotReload: boolean | null
  nativePresence: boolean
  nativeTasks: boolean
  delegatedLaunch: boolean

  requiresNewSessionAfterInstall?: boolean
}
```
The harness adapter remains authoritative for runtime capability.
The guide explains usage.
---
27. Initial Harness Guides
Do not publish empty skills merely to have a list.
Create draft records for supported harness keys.
Publish only when useful content exists.
---
27.1 Codex
Initial useful content can include:
real `CODEX_THREAD_ID` / session identity expectations;
native rollout lifecycle presence;
native companion behavior;
MCP registration/reload behavior where verified;
Tasks remain MCP-synchronized unless a trusted native checklist contract is later added.
---
27.2 Muse
Initial useful content can include:
native session lifecycle observer;
retained-frame lifecycle parsing;
actual Muse session identity;
Tasks remain MCP-driven.
---
27.3 OpenCode
This should become one of the richest initial harness guides.
It can include:
OpenCode MCP bootstrap;
native todo integration via `todo.updated`;
stable todo fields;
planned/implemented interactive presence plugin;
`session.status`;
`session.idle`;
restart requirement after plugin installation if applicable;
`opencode run` process-worker behavior;
never use arbitrary test commands as evidence for an interactive root.
---
27.4 Claude Code
Start as draft or minimal published content.
Only document verified behavior.
Potential content:
Projects MCP registration;
rule discovery through `CLAUDE.md`;
shared tasks exist but no assumed private task storage;
MCP Tasks remain canonical synchronization path until an independent native contract is available.
---
27.5 Cline
Potential content:
Projects registration;
process launch/presence;
checklist text is not currently treated as stable automatic todo identity.
---
27.6 Gemini
Initially setup/activation-only guidance if that is all that is verified.
Do not invent harness behavior.
---
28. Harness Guide Selection
The agent should not have to search all harness guides.
`guidance_resolve` knows the current:
```text
harnessKey
```
and returns the applicable guide when one is published.
Example:
```ts
{
  required: [
    "projects-core",
    "projects-direct-implementation",
    "projects-live-presence",
    "projects-tasks-todos"
  ],

  recommended: [
    "harness-opencode"
  ]
}
```
---
29. MCP Skills Implementation
Because the server already targets modern MCP protocol revision `2026-07-28`, add the Skills extension where SDK support permits it.
Server capability:
```json
{
  "resources": {},
  "extensions": {
    "io.modelcontextprotocol/skills": {
      "directoryRead": true
    }
  }
}
```
Implement:
```text
skills/list
skills/get
resources/read
resources/directory/read
```
Skills are surfaced as:
```text
skill://876-projects/projects-direct-implementation/SKILL.md
skill://876-projects/projects-live-presence/SKILL.md
skill://876-projects/harness-opencode/SKILL.md
```
---
30. Do Not Depend Only on MCP Skills Support
Not every harness will support the extension immediately.
Build a universal fallback.
Projects MCP should additionally expose:
```text
guidance_resolve
guidance_list
guidance_get
```
or equivalent Projects-prefixed names.
These tools return the same canonical guidance content.
Compatibility flow:
```text
Client supports MCP Skills?
        ↓ yes
use skills/list / skills/get / resources/read

        ↓ no
use guidance_resolve / guidance_get
```
The guidance registry is transport-neutral.
---
31. Guidance Resolver
Introduce a resolver service.
Conceptual input:
```ts
type GuidanceResolveInput = {
  projectId?: string
  issueId?: string
  runId?: string
  executionId?: string

  workIntent:
    | 'planning'
    | 'implementation'
    | 'review'
    | 'verification'
    | 'investigation'
    | 'documentation'
    | 'reconciliation'

  executionPattern?: string
  role?: string
  harnessKey?: string

  currentLifecycleState?: string

  clientCapabilities?: {
    skillsExtension?: boolean
    resources?: boolean
  }
}
```
Output:
```ts
type GuidanceResolveResult = {
  required: ResolvedGuidance[]
  recommended: ResolvedGuidance[]
  optional: ResolvedGuidance[]

  conflicts: GuidanceConflict[]

  resolutionVersion: string

  expiresAt?: number
}
```
---
32. Integrate Guidance Resolution Into Projects Intake
Do not require every agent to remember to call a completely unrelated resolver.
Preferred:
```text
development_work_prepare
```
or a new higher-level:
```text
projects_intake
```
returns guidance automatically.
Example:
```ts
{
  intent: {...},

  guidance: {
    required: [
      {
        slug: "projects-core",
        revision: 7,
        uri: "skill://876-projects/projects-core/SKILL.md"
      },
      {
        slug: "projects-direct-implementation",
        revision: 3,
        uri: "skill://876-projects/projects-direct-implementation/SKILL.md"
      }
    ]
  }
}
```
This ensures the guidance decision is server-driven.
---
33. Dynamic Guidance During a Run
Guidance may become relevant after intake.
Examples:
Direct → delegation
First delegation mutation returns:
```text
projects-orchestration now required
projects-briefs-delegation now required
```
Run enters verifying
Return:
```text
projects-review-verification
```
Session takeover
Return:
```text
projects-resume-takeover
```
Tracking health degrades
Return:
```text
projects-reconciliation
```
Tool responses can contain a structured:
```ts
guidanceHints: {
  required: [...]
}
```
Avoid dumping full markdown into every response.
---
34. Guide Loading Receipt / Observation
Projects may need to know whether required guidance was offered.
Do not pretend it can prove a model internally understood the text.
Track only observable events such as:
```text
resolver returned guide
client requested guide
skill resource read
skill activated if host exposes that event
```
Example:
```ts
type GuidanceUsage = {
  executionId?: string
  guidanceRevisionId: string

  event:
    | 'resolved'
    | 'read'
    | 'activated'

  harnessKey?: string
  occurredAt: number
}
```
This telemetry can later identify ineffective guidance.
Do not store private model reasoning.
---
35. Cache and Version Semantics
Each published revision has:
```text
revision ID
revision number
SHA-256 digest
publishedAt
```
Resources return:
```text
etag/digest
ttlMs
cacheScope
```
Agents/hosts may cache immutable revisions.
Resolvers can return stable revision URIs.
When a new revision publishes, new resolutions return the new revision.
An Execution may record which revision set it received for debugging.
---
36. Offline / Service Failure Behavior
Mandatory compliance must not disappear if guidance cannot be fetched.
Use three fallback layers.
```text
1. AGENTS.md / CLAUDE.md mandatory block
2. local .agents/rules/876-projects.md Core Contract
3. bundled MCP Core fallback
```
Detailed workflow guidance may be temporarily unavailable.
When that happens:
```text
disclose guidance resolution failure
continue only already-authorized work
use bundled Core Contract
create reconciliation/diagnostic obligation
retry at next boundary
```
Do not block all engineering solely because an optional detailed guide cannot download.
---
37. Console — Administrative Guidance Management
876 Console is the correct administration surface for system-owned guidance.
There is already a Projects administration section under:
```text
apps/console/src/app/(app)/projects/
```
Add a new area:
```text
/projects/guidance
```
Possible label:
```text
Agent Guidance
```
or:
```text
AI Guidance
```
Prefer a human-readable admin label over “MCP Rules.”
The content applies beyond MCP internals.
---
38. Console Guidance Navigation
Suggested tabs:
```text
Catalog
Core Contract
Skills & Guides
Harnesses
Assignments
Revisions
Usage
```
Future:
```text
Customer Rules
Team Rules
Uploads
```
---
39. Console Catalog Page
Show:
name;
slug;
kind;
enforcement;
scope;
status;
current revision;
harness targeting;
work intent targeting;
last published;
author.
Filters:
```text
Published
Draft
Mandatory
Harness-specific
System
Planning
Implementation
Orchestration
Recovery
```
---
40. Guidance Editor
Editor should support:
```text
Markdown
frontmatter preview for skills
resource manifest
applicability
enforcement
scope
```
Do not directly edit a published revision.
Editing starts a new draft revision.
---
41. Skill Bundle Editor
For `kind = skill`:
```text
SKILL.md
references/
templates/
examples/
```
Console can initially support markdown/text resources.
Executable scripts should either be omitted from V1 or require a significantly stronger security model.
Do not casually allow arbitrary uploaded scripts to execute on customer coding machines.
---
42. Publish Workflow
Suggested:
```text
Draft
  ↓
Validate
  ↓
Preview resolved contexts
  ↓
Publish
  ↓
immutable revision
```
Validation includes:
valid unique slug;
Agent Skills frontmatter if applicable;
`name`;
`description`;
referenced files exist;
no broken relative links;
applicability valid;
no attempt to override system-protected invariants;
resource digests generated.
---
43. Preview “What Would This Agent Receive?”
This is important.
Console should let an admin simulate:
```text
Harness: OpenCode
Role: root
Intent: implementation
Pattern: direct
Lifecycle: implementing
Project: 876 Projects
```
and see:
```text
Required
- projects-core v7
- projects-direct-implementation v3
- projects-live-presence v5
- projects-tasks-todos v4

Recommended
- harness-opencode v2
- projects-development-links v2
```
This will make the resolver debuggable.
---
44. Harness Matrix in Console
Console should show:
Harness	MCP	Native Live	Process Live	Native Tasks	Delegation	Guide
Codex	✓	✓	✓	MCP	✓	Published
Muse	✓	✓	✓	MCP	✓	Published
OpenCode	✓	target ✓	✓	✓	target ✓	Published
Claude	✓	pending	process/adapter	MCP	target ✓	Draft
Cline	✓	limited	✓	MCP	target ✓	Draft
Gemini	✓	TBD	TBD	MCP	target ✓	Draft
Populate this from the harness adapter registry, not manually duplicated status.
The guide is explanatory.
Runtime capability is authoritative.
---
45. Console Audit
Publishing agent rules is a high-impact administrative action.
Record:
```text
who
what artifact
revision
before/after
when
publish/unpublish/rollback
```
Use existing Console/audit patterns.
---
46. Console Permissions
Introduce explicit permissions rather than using a generic admin wildcard.
Illustrative:
```text
projects.guidance.read
projects.guidance.write
projects.guidance.publish
projects.guidance.system
```
System-owned core rules should require stronger staff-level authority.
Future organization-authored rules use organization-scoped authority.
---
47. Admin API
Suggested system/admin routes:
```text
GET    /v1/admin/projects/guidance
POST   /v1/admin/projects/guidance
GET    /v1/admin/projects/guidance/:id
PATCH  /v1/admin/projects/guidance/:id

GET    /v1/admin/projects/guidance/:id/revisions
POST   /v1/admin/projects/guidance/:id/revisions

POST   /v1/admin/projects/guidance/:id/publish
POST   /v1/admin/projects/guidance/:id/retire
POST   /v1/admin/projects/guidance/:id/rollback

POST   /v1/admin/projects/guidance/resolve-preview
```
Follow existing 876 admin SDK/API composition patterns rather than making Console call database tables directly.
---
48. Runtime Guidance API
Agent-facing read API should be separate from admin writes.
Illustrative:
```text
POST /v1/organizations/:orgId/guidance/resolve

GET /v1/organizations/:orgId/guidance/catalog
GET /v1/organizations/:orgId/guidance/:slug
GET /v1/organizations/:orgId/guidance/:slug/revisions/:revision
```
Eventually organization/project-scoped custom guidance can flow through the same resolver.
---
49. Repository Setup Experience for External Customers
Create an explicit onboarding workflow.
Potential UI:
```text
876 Projects
Settings
Developer setup
Connect coding agents
```
User chooses:
```text
Claude Code
Codex
OpenCode
Muse
Cline
Gemini
Other
```
Projects shows:
```text
1. install/authenticate 876 runtime
2. connect Projects MCP
3. initialize this repository
4. restart/reload if required
5. verify
```
---
50. Add `876 projects init`
Recommended new command:
```bash
876 projects init
```
Purpose:
```text
one-time repository bootstrap
```
It should:
detect repository root;
detect active/installed harnesses;
ensure Projects MCP registration using trusted adapters;
create/update the mandatory 876 Projects block in `AGENTS.md`;
create/update equivalent block in `CLAUDE.md`;
create `.agents/rules/876-projects.md`;
create compatibility links where safe;
verify Projects MCP;
verify authentication;
inspect Live capability;
report reload/restart/new-session requirements;
never install the full guidance library locally.
---
51. Safe File Mutation
`876 projects init` must not overwrite customer instruction files.
Use marker-delimited managed blocks.
Example:
```markdown
<!-- 876-projects:start -->
...
<!-- 876-projects:end -->
```
The CLI owns only that block.
Everything else belongs to the customer.
Same for `CLAUDE.md`.
---
52. Existing Rules in Customer Repositories
Projects must coexist with customer rules.
The bootstrap should never replace:
```text
their coding style
their architecture instructions
their build commands
their security policy
```
The local Projects Core Contract only governs Projects tracking/integration behavior.
Future server-hosted customer rules are additive and scoped.
---
53. Setup Prompt Shown in the UI
The copy/paste instruction can be concise.
Example:
```text
Set up this repository for 876 Projects.

Use the connected 876 Projects MCP and trusted 876 setup tools. Do not manually
edit harness MCP configuration.

Initialize the repository's mandatory Projects tracking and verified Live
presence contract in AGENTS.md and CLAUDE.md, create the canonical local
876 Projects Core Contract, verify this harness's MCP activation and Live
capability, and report any restart/new-session requirement.

Do not download the full Projects guide into this repository. Detailed Projects
guidance must be loaded on demand from the Projects MCP.
```
The trusted runtime performs deterministic setup.
The prompt should not contain pages of setup instructions.
---
54. `876 mcp ensure` and `876 projects init`
Keep responsibilities distinct.
`876 mcp ensure <harness>`
Machine/harness MCP registration.
`876 projects init`
Repository Projects contract + current-harness readiness.
`projects init` can call `mcp ensure` internally.
---
55. Multi-Harness Machines
`876 projects init` should not force configuration of every harness unless requested.
Default:
```text
ensure current harness
```
Optional:
```bash
876 projects init --all-installed
```
uses:
```text
876 mcp sync
```
and reconciles all supported harnesses.
---
56. First-Time Harness Activation
The runtime must report:
```text
ready
reload-required
restart-required
new-session-required
unsupported
failed
```
A config write is not “ready.”
The current harness session must actually discover/authenticate Projects.
---
57. Future User / Team Rule Synchronization
This is not part of the first implementation.
However, the architecture must deliberately support it.
The future product goal is:
> A user or team can create/upload guidance once and have it available across their machines, repositories, cloud agents, and Projects-connected environments according to scope.
Examples:
```text
User global rule
Organization rule
Team rule
Project rule
Repository rule
Skill bundle
```
---
58. Future Custom Rule UX
Possible future Projects UI:
```text
Settings
AI Guidance
```
Users can:
```text
Create Rule
Create Skill
Upload Skill
Apply to organization
Apply to team
Apply to project
Apply to repositories
Apply only to me
```
This may eventually exist in 876 Projects itself for customer admins.
876 Console remains the staff/system administration surface.
---
59. Future Cross-Machine Synchronization
Because content lives server-side:
```text
Laptop
Desktop
Cloud VM
Phone-admin UI
Hosted agent fleet
```
all resolve the same guidance.
No special file sync between machines is required.
Machines fetch the currently published server guidance.
This is the correct long-term model.
---
60. Future User Upload Security
Do not design “upload skills” as unrestricted executable code sync.
Separate:
```text
instruction content
```
from:
```text
executable scripts
```
V1 customer-authored Skills should preferably allow:
Markdown;
reference text;
templates;
static structured files.
Executable scripts require:
stronger trust model;
signatures;
review/approval;
sandboxing;
explicit host consent.
Do not bake unsafe code distribution into the initial guidance model.
---
61. Future Team Model
Reserve `team` scope even before full team UI exists.
Later:
```text
Organization
  └── Team
       ├── Project A
       └── Project B
```
A Team guidance binding can apply to both projects.
Moving a project/team should cause the resolver to recalculate inherited guidance.
---
62. Future User Preferences
User-scoped guidance is useful for preferences but must not override stronger org/system requirements.
Examples:
```text
"Prefer tests first"
"Use concise commit messages"
"Prefer X harness"
```
These should be lower precedence than mandatory compliance rules.
---
63. Guidance Provenance
Every resolved item should tell the agent/diagnostics where it came from.
Example:
```ts
{
  slug: "frontend-a11y",
  source: {
    scopeType: "team",
    scopeId: "team_frontend"
  }
}
```
This makes conflicts explainable.
---
64. Tool Defects to Fix Before / During Restructure
The guidance system should not be used to paper over known MCP/API defects.
These should become explicit implementation tasks.
---
64.1 Fix `issue_development_links` schema drift
Current observed failure:
```text
server returns development link properties
that the MCP output schema rejects
```
Result:
```text
issues with links fail tool output validation
issues without links succeed
```
Fix:
use one canonical development-link schema;
server response and MCP output schema import the same source;
add populated-link regression test;
remove reliance on Live payload as workaround.
Priority:
```text
P0
```
---
64.2 Make Run state transitions discoverable
Agents should not guess:
```text
proposed → planning → ready → implementing → verifying → completed
```
Return state capabilities.
Example:
```ts
{
  status: "proposed",
  transitions: {
    allowed: ["planning", "canceled"],
    completionResults: []
  }
}
```
Invalid transitions should say:
```text
Cannot transition proposed → verifying.
Allowed transitions: planning, canceled.
```
Priority:
```text
P0/P1
```
---
64.3 Consider a canonical Run transition operation
Current distinction between:
```text
runs_update(status = canceled)
```
and:
```text
runs_complete(result = canceled)
```
is difficult for agents.
Evaluate:
```text
runs_transition
```
or a higher-level lifecycle tool that selects the correct underlying operation.
Do not change semantics casually; preserve audit history.
---
64.4 Fix `issue_plan_upsert` exactly-one error
If neither:
```text
bodyMarkdown
richContent
```
is supplied, the error currently describes the “both supplied” case.
Change to:
```text
Exactly one of bodyMarkdown or richContent is required.
Received neither.
```
Likewise distinguish:
```text
received both
```
---
64.5 Improve `development_work_prepare` schema guidance
Make it obvious in tool metadata:
```text
At most one issue may use implementNow: true in a call.
```
Better yet, shape the schema so this is difficult to misunderstand.
---
64.6 Historical strict-policy reconciliation
Current stale Runs can be impossible to complete if old required evidence never existed.
Do not fabricate evidence.
Add an explicit durable resolution path such as:
```text
reconciled-with-known-gaps
```
or:
```text
tracking exception / administrative reconciliation record
```
Record:
missing evidence;
why it cannot be reconstructed;
who/what reconciled it;
source evidence;
timestamp.
This must not make normal fresh Runs bypass policy.
---
64.7 Delegated worker bearer authentication
The incomplete delegated-auth groundwork was deliberately not merged.
Implement the actual path:
```text
short-lived Projects delegation token
→ authenticate API transport
→ verify worker
→ worker-scoped routes
→ no platform secret
```
Workers must never need:
```text
API_876_SECRET_KEY
```
Test the actual MCP process end-to-end.
---
64.8 OpenCode interactive Live presence
Implement the planned trusted OpenCode presence path based on real OpenCode lifecycle/session events.
Target:
```text
OpenCode active → Live
OpenCode idle → lease expires
OpenCode resumes → Live
```
Do not use arbitrary wrapped test commands as proof that the interactive root is active.
---
64.9 Process presence finalization — already fixed
PR #832 has already merged the rule:
> A process wrapper may only finish the process Execution it registered itself.
Preserve regression coverage.
Still add lease-ownership hardening so arbitrary children cannot falsely prove root activity.
---
64.10 Known-red baseline tests
Fix stale baseline tests such as server-instruction text drift.
A permanently red baseline forces every agent to independently prove that a failure predates its change.
This wastes agent usage and weakens confidence.
---
65. Self-Describing Tool Contracts
As part of this restructuring, improve tool metadata.
Every tool description should answer:
```text
What is this for?
Who can use it?
What lifecycle states allow it?
What important constraints exist?
What does it not do?
```
Avoid huge descriptions.
Important constraints belong directly next to the tool.
Example:
```text
development_work_prepare:
Prepares work tracking. Does not start execution.
At most one issue may set implementNow=true.
```
---
66. Machine-Readable Capabilities
Introduce read-only capability payloads instead of requiring prose lookup for deterministic facts.
Potential:
```text
run.lifecycleCapabilities
project.developmentCapabilities
harness.integrationCapabilities
```
Examples:
```ts
type RunCapabilities = {
  allowedTransitions: string[]
  allowedCompletionResults: string[]
  completionBlockers: string[]
}
```
---
67. Improve Error Responses
Errors should include:
```ts
{
  code: string
  message: string
  details?: {
    expected?: unknown
    received?: unknown
    allowed?: unknown[]
    remediation?: string
  }
}
```
The model should not need an error skill to decode basic argument mistakes.
---
68. Tracking Guidance Effectiveness
Once guidance is server-side, add aggregate observability.
Track:
```text
harness
model if non-sensitive and already part of execution metadata
tool
error code
guide revisions resolved
whether guide was read if observable
retry outcome
```
This can answer:
```text
OpenCode workers often misunderstand Run transitions
Codex agents rarely do
```
Then decide whether to:
```text
fix tool
improve guide
improve adapter
change server instructions
```
Never collect private chain-of-thought.
---
69. Guidance Health Dashboard
Future Console / Projects diagnostics can show:
```text
Most common MCP errors
Errors by harness
Guides associated with failed flows
Outdated harness guides
Unpublished changes
Guidance conflicts
Clients missing Skills extension
```
This turns agent friction into product feedback.
---
70. Suggested Repository Code Organization
Illustrative server modules:
```text
apps/projects-api/src/modules/guidance/
├── guidance.routes.ts
├── guidance.controller.ts
├── guidance.service.ts
├── guidance.repository.ts
├── guidance.resolver.ts
├── guidance.validation.ts
├── guidance.admin-routes.ts
└── guidance.errors.ts
```
Shared contracts:
```text
packages/projects/src/guidance/
├── types.ts
├── schemas.ts
├── resolver.ts
└── index.ts
```
MCP:
```text
apps/projects-mcp/src/guidance/
├── register.ts
├── resolve-tool.ts
├── resources.ts
├── skills-extension.ts
├── fallback.ts
└── cache.ts
```
Agent runtime:
```text
packages/agent-runtime/src/guidance/
├── bootstrap.ts
├── local-contract.ts
└── readiness.ts
```
Console:
```text
apps/console/src/app/(app)/projects/guidance/
├── page.tsx
├── [guidanceId]/
├── harnesses/
├── revisions/
└── _components/
```
Follow actual repository conventions during implementation rather than blindly creating these exact files.
---
71. Seed Strategy for First-Party System Guidance
Do not make production depend on manually creating every initial guide through Console.
Create a repeatable seed/import mechanism.
Initial source can be reviewed markdown files in a controlled internal seed directory.
Example:
```text
apps/projects-api/src/modules/guidance/system-seed/
```
or a dedicated package.
Seed behavior:
```text
stable slug
checksum content
create missing artifact
create new revision if checksum changed
do not silently publish unless explicitly configured
```
After initial migration, Console becomes the normal editing/publishing surface.
---
72. Migrating the Existing Guide
Create a migration script that takes:
```text
.agents/rules/876-projects-mcp.md
```
and turns its detailed concepts into the new initial catalog.
Do not merely split by Markdown heading automatically and publish blindly.
Perform an editorial migration.
Map each section intentionally.
---
73. Current Rule → Target Destination Mapping
Current content	Target
Projects mandatory	local Core + server instructions
Live mandatory	local Core + server instructions + Live skill
Authorization boundaries	Core
Intake	Direct/Planning guides
bounded discovery	Direct/Planning guides
Plan semantics	Planning guide
Run lifecycle	Run Lifecycle guide + machine-readable API
model/harness identity	Core + harness guides
Tasks/todos	Core summary + Tasks skill
Steps	Direct/Orchestration skills
native task adapters	Harness guides
Live adapter mechanics	Live skill + harness guides
resume/takeover	Resume skill
multiple assignments/session	Resume/Direct skill
Brief requirements	Delegation skill
orchestration authority	Orchestration skill
worker authority	Worker skill
Verification	Review/Verification skill
Reports	Completion + Worker skills
GitHub links	Development Links skill
completion ordering	Completion skill
software vocabulary	Software Understanding skill
non-blocking outage recovery	Core summary + Reconciliation skill
local pending-tracking behavior	Reconciliation skill
capture privacy	Core privacy summary + harness/capture reference
native commands	harness-specific references
tool constraints	tool schema / descriptions, not skills
---
74. Do Not Duplicate Vocabulary Everywhere
The current MCP server appends canonical vocabulary.
Keep one canonical vocabulary package.
Guides can reference vocabulary concepts.
Do not embed independent definitions in every skill.
If a skill needs a definition, link/read the canonical resource or include a short summary.
---
75. Server Guidance Must Remain Version-Compatible
MCP clients may be old.
Support:
```text
modern Skills-aware client
legacy resource-capable client
tool-only fallback client
```
Resolver output should remain usable even when the host ignores extension methods.
---
76. Security Model for Server Guidance
Server guidance is trusted content and can influence agents that hold tools.
Treat it as code-adjacent configuration.
Requirements:
authorization on admin writes;
immutable revisions;
audit log;
explicit publish;
content size limits;
file type allowlist;
script restrictions;
no secrets;
safe rendering in Console;
checksum/digest;
tenant isolation for future customer content.
---
77. Prompt Injection / Untrusted Content Boundary
Future user-uploaded skills are user-controlled content.
They must not silently acquire system authority.
Resolution results should preserve provenance.
System policy should remain distinguishable from:
```text
organization guidance
team guidance
user preference
```
Agents should be told that lower-trust guidance cannot override protected system constraints.
---
78. Recommended Guidance Content Limits
Suggested defaults:
```text
Core contract:       <= 1,200 words
Server instructions: <= 450 words
Individual SKILL.md: target <= 2,500 words
Supporting references: load only when needed
```
Do not create monolithic “everything” skills.
---
79. Nested / Supporting Skill Resources
A skill can instruct:
```text
Read references/run-lifecycle.md only if Run transition repair is needed.
```
This gives a second level of progressive disclosure.
Example:
```text
projects-orchestration/SKILL.md
       ↓
references/delegation.md
references/integration.md
templates/brief.md
```
---
80. Do Not Automatically Load Every Recommended Guide
Required:
```text
must load
```
Recommended:
```text
agent/host may load when relevant
```
Optional:
```text
discoverable
```
This prevents the resolver itself from recreating the context-overload problem.
---
81. Guidance Change During an Existing Execution
Do not silently replace the mental contract mid-step.
If a mandatory system guide publishes a new version during an Execution:
critical security policy can be flagged immediately;
normal workflow updates take effect at the next logical boundary;
record which revision set the Execution resolved.
This behavior should be defined later in detail.
For V1, re-resolve guidance at:
```text
startup
role/topology change
resume/takeover
verification boundary
reconciliation boundary
```
---
82. Implementation Phases
---
Phase 0 — Stabilize Known Defects
Before relying on guidance to improve agent behavior:
fix development-link schema mismatch;
improve Run transition discoverability/errors;
fix exactly-one plan validation;
document/enforce one `implementNow`;
design historical strict-policy reconciliation;
fix known-red instruction baseline;
preserve PR #832 process ownership regression.
This makes guidance architecture sit on a reliable tool surface.
---
Phase 1 — Finish Delegated Worker Authentication
Implement secret-less delegated bearer transport end-to-end.
Acceptance:
```text
worker receives delegation token
worker receives no platform secret
MCP starts
token verifies
worker-safe reads work
worker-safe writes work
operator-only calls denied
```
This is required for large multi-agent use.
---
Phase 2 — Define Guidance Contracts
Add shared types/schemas for:
```text
GuidanceArtifact
GuidanceRevision
GuidanceResource
GuidanceBinding
GuidanceResolveInput
GuidanceResolveResult
GuidanceUsage
GuidanceConflict
```
Do not build UI before the domain model is stable.
---
Phase 3 — Projects API Guidance Registry
Implement:
repository;
service;
system seed;
immutable revisions;
publish/retire;
resolver;
runtime read API;
admin API;
audit events.
Only system guidance is enabled in V1.
Future scopes are schema-reserved but not user-editable.
---
Phase 4 — Migrate Current Rules
Create new local:
```text
.agents/rules/876-projects.md
```
Reduce to Core Contract.
Move detailed guidance into initial server artifacts.
Keep compatibility symlinks.
Update `AGENTS.md` / `CLAUDE.md`.
---
Phase 5 — Server Instructions Refactor
Change:
```text
sync-instructions.mjs
```
so it no longer assumes the giant guide is local.
Maintain a small bundled fallback source.
At server startup:
```text
try published System Core instructions
↓
validate
↓
cache
↓
fallback to bundled instructions if unavailable
```
Do not make MCP initialization hang indefinitely on guidance fetch.
Use a short timeout.
---
Phase 6 — MCP Resources
Add:
```text
resources capability
resources/read
```
for published guidance.
Expose stable URIs.
Add caching/digests.
---
Phase 7 — MCP Skills Extension
Implement:
```text
io.modelcontextprotocol/skills
skills/list
skills/get
resources/directory/read
```
where SDK/runtime support permits.
Add protocol-level tests.
---
Phase 8 — Universal Guidance Tools
Add fallback tools:
```text
guidance_resolve
guidance_get
guidance_list
```
These are required even if Skills is implemented because older/non-supporting harnesses need the same content.
---
Phase 9 — Projects Intake Integration
Update `development_work_prepare` or create `projects_intake`.
Return required guidance automatically.
Do not require the agent to infer its own guide set.
---
Phase 10 — Lifecycle Guidance Hints
Add lightweight guidance hints to key transitions:
```text
delegate
verify
resume
reconcile
complete
```
Return only IDs/metadata, not full content.
---
Phase 11 — Console Admin
Add:
```text
Projects → Agent Guidance
```
with:
catalog;
editor;
revision history;
publish;
rollback;
applicability;
preview resolver;
harness matrix;
audit.
---
Phase 12 — External Setup Flow
Implement:
```text
876 projects init
```
and Projects UI onboarding.
Test new repository setup from scratch with each supported harness.
---
Phase 13 — Harness Guidance
Publish known factual harness guides.
Start with:
```text
Codex
Muse
OpenCode
```
Keep other harness guides draft until sufficient verified content exists.
---
Phase 14 — OpenCode Native Presence
Complete OpenCode plugin/bridge and integrate its harness guide/readiness state.
Test:
```text
active → Live
idle → offline
resume → Live
```
---
Phase 15 — Durable Reconciliation
Implement the previously planned server-side reconciliation obligation/outbox and GitHub merge reconciliation.
Then update:
```text
projects-reconciliation
```
to describe actual product behavior rather than local-file fallback as the primary mechanism.
---
Phase 16 — Observability / Guidance Analytics
Add non-private aggregate telemetry.
Use it to decide whether future friction is:
```text
tool defect
guide issue
harness adapter issue
policy issue
```
---
83. Testing Strategy
---
Unit tests
Cover:
guidance resolution;
scope precedence;
mandatory system protection;
applicability;
revision publishing;
checksum;
conflicts;
skill manifests;
URI resolution;
fallback instructions.
---
API integration
Test:
```text
publish guidance
resolve guidance
read exact revision
retire guidance
rollback
tenant isolation
admin authorization
```
---
MCP protocol tests
Test:
```text
server instructions
resources/read
skills/list
skills/get
directory/read
tool fallback
old client without Skills
```
---
Setup tests
Create fixture repositories:
```text
empty repo
AGENTS only
CLAUDE only
both
existing customer instructions
existing old 876 rule
```
Verify:
```text
876 projects init
```
does not destroy existing content.
---
Harness acceptance matrix
Test at minimum:
```text
Claude
Codex
OpenCode
Muse
Cline
Gemini
```
for:
```text
discovery
MCP registration
activation state
guidance retrieval
Live readiness
task behavior
restart behavior
```
where supported.
---
84. V1 Acceptance Criteria
The restructure is complete when:
`AGENTS.md` and `CLAUDE.md` still clearly say Projects tracking and verified Live presence are mandatory.
The complete giant Projects guide is no longer required in every agent context.
`.agents/rules/876-projects.md` is a small Core Contract.
old `876-projects-mcp.md` references remain compatible.
Projects API owns published detailed guidance.
Console can edit/version/publish system guidance.
MCP can serve guidance as Resources.
MCP Skills-capable clients can discover Projects Skills.
non-Skills clients can use guidance tools.
intake returns the required guidance set.
direct work does not load orchestration guidance.
planning does not load implementation-only guidance.
orchestrators receive delegation/orchestration guidance.
harness-specific guidance is selected only for the active harness.
outage fallback still preserves the mandatory Projects/Live invariant.
guidance content is revisioned and auditable.
no user/team custom editing is exposed yet, but the schema supports future scopes.
known product defects are not hidden behind skills.
delegated workers can authenticate without the platform secret before large-scale fan-out is considered complete.
OpenCode has a truthful interactive Live path before being labeled fully Live-capable.
---
85. V2 Review Questions for the External AI
The external reviewer should specifically challenge:
Is a single generalized GuidanceArtifact model sufficient, or should Skills and Rules have separate domain models?
Is the proposed scope precedence correct?
Should user guidance sit above or below repository guidance?
Should system Core instructions ever be dynamically fetched, or only bundled?
Should server instructions resolve per organization or remain globally identical?
Should `projects_intake` replace `development_work_prepare`, wrap it, or remain separate?
How should mandatory guide revision changes affect already-running Executions?
Is the fallback tool approach sufficient for non-Skills hosts?
How should MCP Skills approval/integrity semantics map to 876 organization trust?
How should external customer uploads be quarantined/validated?
Should skill bundle files live in Storage or a dedicated content service?
Is Team scope worth reserving before Teams are implemented?
Should harness-specific guides be first-class artifacts or dynamically generated from HarnessAdapter capability metadata plus a smaller narrative guide?
How should guidance telemetry avoid becoming noisy or privacy-sensitive?
Should Run transition capability data be added directly to Run schemas or exposed by a separate lifecycle capability endpoint?
What is the cleanest historical tracking-exception model?
Should local Core Contract updates ever be automatically rewritten after initial setup, or should the MCP/server instruction version carry newer requirements?
What is the best customer-facing name: Rules, Agent Guidance, AI Guidance, Skills, or a combination?
Should organization/project custom guidance be part of Projects itself or a broader 876 Enterprise policy service in the future?
Which parts of this plan should ship before external beta versus after customer validation?
---
86. Recommended Product Terminology
Avoid calling every content object a “rule.”
Suggested UI hierarchy:
```text
Agent Guidance
├── Core Rules
├── Skills
├── Guides
└── Harness Guidance
```
Internal generalized object:
```text
GuidanceArtifact
```
Definitions:
```text
Core Rule
  mandatory universal constraint

Skill
  reusable workflow loaded when applicable

Guide
  explanatory/reference material

Harness Guidance
  verified adapter/setup/runtime differences
```
This terminology is clearer than “MCP rules.”
---
87. Final Target Experience
New customer
```text
User opens 876 Projects
        ↓
Connect coding agent
        ↓
selects OpenCode
        ↓
runs trusted setup
        ↓
MCP configured
        ↓
repo receives tiny Projects mandatory block + Core Contract
        ↓
new session if required
        ↓
Projects verifies connection + Live capability
```
User asks agent to implement a feature
```text
agent sees mandatory Projects rule
        ↓
Projects intake
        ↓
server resolves:
  Core
  Direct Implementation
  Live
  Tasks
  OpenCode
        ↓
agent loads only those
        ↓
registers Issue/Run/Execution
        ↓
syncs todo list
        ↓
verifies Live
        ↓
implements
```
Agent decides to fan out
```text
delegation starts
        ↓
Projects returns new required guidance:
  Orchestration
  Delegated Worker
  Briefs
        ↓
root loads it
        ↓
workers receive worker-specific guidance
```
User later works from another machine
No giant rule library needs to be copied.
The repo bootstrap is already there.
The new harness connects to Projects and receives the current published guidance from the server.
---
88. Final Architectural Principle
The system should converge on:
```text
Mandatory truth stays small and unavoidable.
Detailed knowledge stays centralized and versioned.
Agents load only what the current work requires.
Harness differences are explicit but isolated.
Tools enforce deterministic rules themselves.
Console controls first-party guidance.
Future customer rules reuse the same scoped architecture.
```
The most important distinction is:
> **Rules tell an agent what must be true. Skills teach the agent how to perform a workflow well. Tools enforce what the server can know deterministically. Runtime observation verifies what actually happened.**
That separation should become the foundation of the next 876 Projects MCP architecture.
---
89. Reference Files Reviewed for This Plan
Current repository sources:
```text
AGENTS.md
CLAUDE.md
.agents/rules/876-projects-mcp.md
.agents/rules/harness-tools.md
apps/projects-mcp/scripts/sync-instructions.mjs
apps/projects-mcp/src/instructions.ts
apps/projects-mcp/src/vocabulary-instructions.ts
apps/projects-mcp/README.md
packages/agent-runtime/src/cli.ts
packages/projects/src/software-vocabulary.ts
apps/console/src/app/(app)/projects/
```
Recent implementation/review context incorporated:
```text
PR #832 — process presence ownership safety
PR #833 — incomplete delegated auth groundwork, closed without merge
PROJ-689 — reliable tracking / delegated authentication work
PROJ-691 — presence reliability
OpenCode MCP error inventory
OpenCode Live presence diagnosis
multi-harness bootstrap plan
reliable tracking/reconciliation plan
OpenCode native presence plan
```
External standards/patterns:
```text
https://developers.openai.com/plugins/build/mcp-server
https://developers.openai.com/plugins/concepts/mcp-server
https://skills.extensions.modelcontextprotocol.io/
https://skills.extensions.modelcontextprotocol.io/specification/stable/skills
https://docs.opencode.ai/docs/skills/
https://docs.opencode.ai/docs/rules/
```


