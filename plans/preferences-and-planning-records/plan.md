# Preferences, planning records and usage foundations

|              |                                                                                                                                                                                                                                       |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status       | Approved (user, 2026-11-09). Revision 3: model guidance is Cloud-only (D15), run attribution (D16), orchestrator-written agent text, runbook and naming (D17), edition feature map (D18). Implementation in progress, phase by phase. |
| Base         | `main` at `d3e32251`. Agent delegation is **merged** (#114).                                                                                                                                                                          |
| Branch       | Community: `feature/preferences-and-planning-records`. Monorepo (Phase 13 only): `feat/projects-model-guidance` from `origin/main`.                                                                                                   |
| Editions     | Projects Community (this repository) and Projects Cloud (876 monorepo, `packages/projects-hosted`, `apps/console`)                                                                                                                    |
| Tracking     | This folder is the record of the run (user: 876 is not used to track this run). Plan, Decisions and Briefs are **copied** into 876 Projects for storage only (§18.4).                                                                 |
| Workers      | Delegated **manually by the user**: Gemini 3.8 Flash High on `agy2`. Fixes by the orchestrator through `agy` or a Claude Code Sonnet subagent at medium effort. See `runbook.md`.                                                     |
| Orchestrator | The Claude Code session that wrote this plan (Opus 5.5, high). Writes every agent-facing text (D17), reviews every report, fixes or delegates fixes, commits each accepted phase.                                                     |
| Naming rule  | No "V2" naming. Pre-release: clean cuts, no compatibility shims.                                                                                                                                                                      |

```
plans/preferences-and-planning-records/
├── plan.md            ← this file: architecture, contracts, decisions index, phases
├── runbook.md         ← who runs what, in which order, what runs in parallel, launch prompts, review protocol, status
├── decisions/         ← D01–D18, one file per decision (index in §4)
├── guidance/          ← every agent-facing text of this run, written by the orchestrator (Phase 00, D17)
├── briefs/            ← 00-shared-rules.md, phase briefs NN-slug.md, child briefs NNa-slug.md
├── reports/           ← <brief file stem>-report.md, written by workers (and 00 by the orchestrator)
└── tools/             ← report-watch.sh (the orchestrator's report and idle watcher)
```

---

## 1. What the user asked for

1. **Project preferences** that organizations, teams, projects and users set, covering how agents write titles, descriptions, goals, plans, briefs and reports, which sections are required, which models may work on a project, which costly agent features are allowed, and what appears on the live view. They apply only when no user or repository instruction already covers the topic.
2. **A standard planning folder** in the codebase, used when 876 Projects is unreachable or the user allows plans in the repository, and importable into 876 Projects later.
3. **Decisions as first-class records** that connect plans, briefs, docs, issues, code and the progressive software docs engine.
4. **Brief size** (S/M/L) and a structure for smaller ("chunked") briefs, with rules about which models take which size.
5. **Model- and harness-specific guidance** attached by the server when it applies, with no extra call and no error when none exists.
6. **Mandatory wording blocks**, starting with the Codex goal, on by default whenever 876 delegates to Codex.
7. **Orchestrators stay free; briefs carry everything.** Frontier orchestrators follow the 876 orchestration rules but are not told how to think. Plans and briefs capture every design decision, architecture choice and answered question. Small briefs for less capable workers are extremely detailed.
8. **A foundation for AI usage capture** (modelled on T3 Code) with budget-aware preferences.
9. **Community vs Cloud**: what each edition gets and how each is provisioned. Cloud adds harness- and model-specific context for 876's own agents, managed from Console.
10. Whether storing CLAUDE.md/AGENTS.md/GEMINI.md, rules and skills per project in 876 belongs in this run.

## 2. What already exists on `main` (verified 2026-11-09)

The repository already has most of the substrate. This plan **fills and connects** it. It adds no parallel models.

| Need                           | Already on `main`                                                                                                                                                                                                                                            | Gap                                                                                                                                         |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Typed settings                 | `PreferenceValue` table, `sdk/src/preferences` (definitions, resolver with org→team→project inheritance and locks), `/preferences` API routes (internal key only), SDK resource (`6efb67c7`, PR #99)                                                         | **Catalog is empty**; no `user` scope; no revisions/audit; no profiles; no agent delivery; internal-only routes; no UI                      |
| Prose settings (style, rules)  | `GuidanceArtifact` kinds `preference`, `template`, `harness-guide`, `skill`; scopes system/org/team/project with locks; `applicability.harnesses/roles/workIntents/paths`; live publish + 60 s MCP pickup (PR #100, #107); seeded `preferences/phase-naming` | No `models`/`modelFamilies` applicability; resolver knows the **caller's** harness, not the **target** of a delegation; no templates seeded |
| Project delivery policy        | `ProjectDevelopmentPolicy` columns (`briefPolicy`, `reportPolicy`, `planPolicy`, `decisionApproval`, `transcriptCapture`, `docsRigor`, …)                                                                                                                    | Stays as-is in this run (D01); a later Issue folds it into the catalog                                                                      |
| Org feature switches           | `agentFeatures` (`liveSessions`, `goals`, `cycles`, `timeTracking`, `captures`, `transcriptCapture`) from Core via a bounded resolver; guidance feature filter                                                                                               | Agents learn them only through filtered text                                                                                                |
| Routing                        | `Tenant.agentRoutingPolicy` (`harnessOrder`, `modelsByHarness`, `profilesByRole`), `AgentRouteHealth`, host profiles, daemon admission                                                                                                                       | No model allow/deny; no brief-size rule                                                                                                     |
| Model identity                 | AI catalog (`AiModel.key/family/aliases`, `AiHarness`, observations, attribution resolver, `Execution.modelKey/harnessKey`); families seeded                                                                                                                 | Guidance cannot target a model or family                                                                                                    |
| Plans, phases, briefs          | `Plan` + `PlanRevision` (RichDoc `contentJson`), `PlanPhase`, `PhaseNote`, `PlanFeedback` (block ids), `Brief` (`kind`, `phaseId`, scope, `recommendedCapability`, temporal lineage `continuation/follow-up/replacement`), `brief_context`, `plan_export`    | No size; no parent/child composition; no folder import/export; no preference snapshot                                                       |
| Decisions                      | `Decision` (run/plan/phase/step, `kind`, `status`, rationale, supersede chain), `decisions_*` tools, project page `projects/[projectId]/decisions`                                                                                                           | No display number, revisions, ADR fields, cross-resource references, inline mentions, or docs/software links                                |
| Reports                        | `ExecutionReport` (`kind`, `status` partial/final, `result`, `bodyMarkdown`, `artifactMetadata`, supersession); daemon recovery reports (synthetic)                                                                                                          | No information contract; headings vary per worker                                                                                           |
| Usage                          | `ExecutionUsage` (one row per execution, nullable token/cost fields, reported vs calculated cost), `ModelCall`, `TaskRuntimeRollup`, `quotaStateJson`, `AiModelRoutePricing` (time-versioned), `AgentRouteHealth`                                            | Only filled when a client sends `usage`; no source events, dedupe, quality, limits or budgets                                               |
| Repository instructions/skills | Guidance `skill` kind, `sourceMode: projects \| repository \| mirrored`, source repository/path/revision/checksum columns (PR #99)                                                                                                                           | No importer, no delivery rule for mirrored copies, no sync                                                                                  |
| Editions                       | Provider slots, `runtimeFeatures` capability, extension slots (incl. `guidanceSources`, `schema`, `mcpTools`), Console → Server Guidance edits system guidance (monorepo #943)                                                                               | No preference profiles; extensions cannot register preference definitions                                                                   |
| Repo-artifact history          | PR #62 and #78 moved delivery tracking records **out of** the repository into Projects                                                                                                                                                                       | Repository folders return only as an authorized fallback and interchange format, never as a parallel store                                  |

Runtime facts verified on this host:

| Fact                                                                                                                                                                                                                                                                                                                                                           | Consequence                                                                                                                                                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Codex CLI 0.167.0: feature `goals` stable and **on by default**. Goals start through the model tool `create_goal` (also `update_goal`, `get_goal`), the TUI `/goal <objective>` or a goal-objective file, or the app-server method `thread/goal/set`. `codex exec` has **no goal flag**. Goals need a persistent thread and record `tokenBudget`/`tokensUsed`. | Headless activation is prompt-driven (`create_goal`) and must be **verified** from the session record; app-server/T3 runtimes can call `thread/goal/set` directly (D09) |
| Claude Code has **Ultracode** ("standing dynamic-workflow orchestration at any effort level"). A keyword trigger is **on by default**: the word `ultracode` in a prompt opts that turn into the Workflow tool. It also has `ultrareview` (cloud multi-agent review).                                                                                           | 876-generated briefs, prompts and guidance must **never contain the trigger word** unless the feature is allowed (D10)                                                  |

## 3. Review of the Codex draft (2026-11-09)

The user supplied four Codex documents. They agree with this plan on the main shape: Community owns one shared implementation, the Projects API owns preference values, Console edits through the API, native records stay authoritative, repo files are a fallback, and T3's usage is a two-plane model. Item by item:

**Adopted**

- **Reports carry an information contract, not fixed headings.** Each section has a semantic key, and validation checks that the information is present, not that a heading matches. Templates differ by role (implementation, research, review, verification, orchestration, recovery). A completeness evaluator gives non-blocking findings. A worker is **never relaunched** because of headings, and recovery reports are exempt (D08).
- **Brief Context Builder** inside `brief_context`, not a new entry point. It gathers binding Decisions (inline), shared rules, the parent brief's cited sections, earlier phase reports, acceptance criteria, scope, verification and docs duties. It is deterministic and uses no paid summarization (§6.6).
- **Preference snapshots.** A Brief revision and an Execution record the effective authoring preferences and binding Decision revisions at creation. Admin edits never mutate running work; security and budget revocations apply immediately (D13).
- **Writing style and detail levels.** `writing.style`: `model-discretion` (default) | `concise` | `detailed` | `custom`. `briefs.detailLevel`: `adaptive` | `detailed` (default) | `exhaustive`. Reports: `adaptive` (default) | `structured` | `strict`.
- **Tri-state feature controls** (`inherit | allow | ask | disable`) for costly features, plus `delegation.maxDepth` and `delegation.maxConcurrentWorkers` (D10).
- **Accidental activation guard**: generated text never contains feature trigger words unless the feature is allowed (verified for Ultracode above).
- **Codex goal activation is verified**, not assumed from a heading (D09).
- **Brief Goal ≠ 876 Goal ≠ Codex goal.** The three are kept distinct in vocabulary and UI.
- **Decisions**: revision history; references pin a revision; accepted choices change by supersession, not rewrite; plan-scoped display numbers (`D08` inside its Plan) so imported files keep their ids; imported "accepted" status is recorded as a source assertion, not as human approval; impact assessment on supersession; integration with Progressive Docs staleness and `docs_check`; embedded Decision blocks; section anchors and outlines from existing RichDoc block ids, without one row per heading (D06, D14).
- **Chunks as child Briefs** with `parentBriefId` and cited parent sections. Composition is separate from the temporal lineage used for retries. Phase acceptance stays separate from child acceptance (D07, corrected from revision 1, which overloaded `predecessorBriefId`).
- **Import staging.** A report whose Execution cannot be identified is staged for reconciliation instead of creating a fabricated execution. Ambiguous parent links are reported, not guessed.
- **Usage ledger refinements**: source-event ids for dedupe between live events and later scans, `quality` (reported/derived/estimated/unavailable), pricing version, parent/child double-count rule, privacy of personal accounts on shared machines, and "advisory" labels where 876 cannot stop usage (D11).
- **Preference profiles** ("Detailed Engineering", "Minimal Reporting") seeded at organization creation in both editions, a non-secret export/import for Community→Cloud moves, preference revisions with audit and optimistic concurrency, and extension-registered definitions for Cloud modules (§9).
- **Operation-boundary delivery.** Agents get a compact summary at startup and detailed requirements only when they create that artifact (§11).

**Changed or rejected**

- _Base `feature/agent-delegation` and waiting on delegation Phases 05–09_: stale. Those phases are merged on `main` (#114).
- _`.876/work/` default_: Codex withdrew it itself in favour of `plans/<work-name>/`, matching D05.
- _Detail level "not from a hardcoded model hierarchy"_: partly rejected. The user explicitly wants model-aware routing. There is no hardcoded hierarchy here: size limits per model family are editable **values** (D07), and detail level follows brief size (`small` ⇒ `exhaustive`).
- _Codex goals default `ask`/`inherit`_: rejected for 876's own delegation. The user wants goals **on by default** when delegating to Codex, and Codex ships the feature on, so the 876 default is `allow` and 876 emits the goal instruction. A user or org can set `ask` or `disable`.
- _Separate `preferences_resolve` as primary_: kept only as an inspection tool (full profile). `guidance_resolve` and the operation-boundary results remain the delivery path.
- _Cloud harness rules via `guidanceSources` or a Console copy_: Cloud's 876-internal harness and model rules are ordinary **system/organization-scope guidance artifacts in the Cloud database**, edited in Console → Server Guidance (exists). No separate store and no extension source are needed (§7.3).
- _Not covered by Codex_: brief **size**, target-aware model guidance through the AI catalog, and repository-instruction storage. Kept from revision 1 (D04, D07, D12).

## 4. Decisions

| ID                                                                     | Decision                                                                                                                                                           |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [D01](decisions/D01-one-home-per-preference-shape.md)                  | Typed values live in `PreferenceValue`, prose in guidance. No third store.                                                                                         |
| [D02](decisions/D02-scopes-user-and-edition.md)                        | Add a `user` scope, profiles and an `edition` lock source. Authoring keys are advisory; policy keys are enforced and exclude `user`.                               |
| [D03](decisions/D03-agents-get-preferences-in-resolve.md)              | Compact settings come at startup through `guidance_resolve`; detailed requirements come at the operation boundary. No settings sync into repos.                    |
| [D04](decisions/D04-target-aware-model-guidance.md)                    | Guidance can target models and families, including delegation targets. An empty result means none, never an error.                                                 |
| [D05](decisions/D05-planning-folder-standard.md)                       | `plans/<slug>/` is the folder standard. It is an authorized fallback and interchange format, with a manifest and storage defaulting to "ask".                      |
| [D06](decisions/D06-decisions-are-entities-and-files.md)               | Decisions are DB entities with plan-scoped numbers, revisions and typed references. In the repo, each is its own file.                                             |
| [D07](decisions/D07-brief-size-and-composition.md)                     | `Brief.size` S/M/L with a rubric; chunks are child Briefs (`parentBriefId`); size drives detail level and routing limits.                                          |
| [D08](decisions/D08-information-contracts.md)                          | Plans, briefs, reports and decisions have information contracts with semantic sections. Headings are free; there are no relaunches for format.                     |
| [D09](decisions/D09-mandatory-wording-blocks.md)                       | Harness mandatory wording lives in `harness-guide` guidance. The Codex goal is on by default and its activation is verified.                                       |
| [D10](decisions/D10-costly-features-policy.md)                         | Costly features use a tri-state policy plus user preference, are off by default, and generated text is guarded against trigger words.                              |
| [D11](decisions/D11-usage-capture-foundation.md)                       | Usage capture copies T3's two planes. Source events are deduped into a ledger on Executions, and estimates are never presented as bills.                           |
| [D12](decisions/D12-repo-instructions-snapshot-now.md)                 | Import repository instruction files and skills as archive-only mirrors now; delivery and sync follow later.                                                        |
| [D13](decisions/D13-preference-snapshots.md)                           | Briefs and Executions snapshot effective preferences and binding Decision revisions.                                                                               |
| [D14](decisions/D14-decisions-feed-software-docs.md)                   | Decisions link to software entities and doc pages. Supersession marks linked docs stale, and `docs_check` sees decision changes.                                   |
| [D15](decisions/D15-model-guidance-is-cloud-only.md)                   | Model-specific guidance is a Cloud feature behind the `modelGuidance` runtime capability. Community reports it off and refuses it.                                 |
| [D16](decisions/D16-run-structure-and-attribution.md)                  | One delivery = Plan + Run; phases = PlanPhases/RunSteps; assignments = Briefs; every agent session = Execution with model identity; files = per-Execution changes. |
| [D17](decisions/D17-orchestrator-writes-agent-text-runbooks-naming.md) | The orchestrator writes all agent-facing text. Every delegated run has a runbook and shared rules. File and display naming is fixed.                               |
| [D18](decisions/D18-edition-feature-map.md)                            | One typed edition feature map (shared / community-only / cloud-only) is the source agents and code read; a test keeps it honest.                                   |

## 5. Principles

1. **User and repository instructions win** for authoring. Preferences fill gaps. Server guidance never overrides a local CLAUDE.md, AGENTS.md or personal style, and 876 never rewrites a harness's local configuration.
2. **Orchestrators get structure, not steering.** Frontier orchestrators get facts (settings, workers available, templates, decisions) and the 876 orchestration rules. Detail goes into the briefs they write for less capable workers.
3. **Preferences are not permissions.** Authoring preferences are advisory. Policy keys (models, costly features, budgets, storage) are enforced where 876 acts. A writing preference never grants access or skips verification.
4. **Never gate a launch.** Policy is enforced in `delegate`, record writes and UI. An observed native launch that breaks policy is recorded and surfaced as a notice. Where 876 cannot stop usage, the limit is labelled advisory.
5. **Fail open.** If 876 is unreachable, agents use bundled defaults and the planning folder, and records are imported later.
6. **One fact, one home.** Native records are authoritative. Repo files are a representation, Console edits through the API, and there are no copies per client.
7. **No paid calls for plumbing.** Context building, validation, import and conflict checks are deterministic.

## 6. Planning records

### 6.1 Folder standard (D05)

```
<planning.repoFolder>/<slug>/          default plans/<slug>/; slug = kebab-case outcome, e.g. sign-in-sessions-and-location
├── plan.md                            required
├── manifest.json                      written by import/export: schema version, file → kind, checksum, 876 ids, reconcile state
├── briefs/                            required when work is delegated
│   ├── 00-shared-rules.md             constraints every worker reads first (not a second AGENTS.md)
│   ├── 01-request-context.md          phase brief: NN-slug.md
│   └── 05a-route-health.md            child brief of phase 05: NN<letter>-slug.md
├── reports/                           <brief file name>-report.md (e.g. 05a-route-health-report.md)
├── decisions/                         Dnn-slug.md, one decision per file (D06)
├── research/                          optional: spikes, source notes, evidence the plan cites
├── guidance/                          optional: agent-facing text written by the orchestrator, installed verbatim (agent-delegation D18)
├── verification/                      optional: smoke checklists, manual test scripts, release gates
├── references/                        optional: diagrams, screenshots, external material
└── tools/                             optional: orchestrator scripts (not imported)
```

- Create only what the work needs. An orchestrator may add folders such as `design/` or `migration/`, which are imported as plan attachments.
- There is no `phases/` folder: phases live in the `plan.md` phase table and each phase has one brief. The `chunks/` folder of `plans/agent-delegation` maps to child briefs on import. Existing folders are not migrated or renamed.
- Numbering is two-digit numeric by default (`planning.phaseNumbering`: `numeric` | `alphabetic`). One folder never mixes schemes. Display names follow `preferences/phase-naming` ("Phase 1"); never M1/A1/AA1/MA1 unless a local convention requires it.
- Front matter carries record fields. Briefs: `{ phase, size, target?, parent?, parentSections?, scopePaths, forbiddenPaths, dependsOn }`. Decisions: `{ id, status, date, supersedes? }`. Reports: `{ brief, status, result, worker }`.

### 6.2 When agents write the folder (`planning.repoStorage`)

| Situation                                                          | Behaviour                                                      |
| ------------------------------------------------------------------ | -------------------------------------------------------------- |
| User or repository instruction covers plan storage                 | Follow it. 876 defaults step aside.                            |
| 876 reachable                                                      | Create native Goals, Issues, Plans, Decisions, Briefs, Reports |
| 876 unreachable, `repoStorage` allows (`during-work`, `permanent`) | Write the folder                                               |
| 876 unreachable, `ask` (default)                                   | Ask the user before writing the folder                         |
| User declines, or `never`                                          | Continue without files and say what will not persist           |
| 876 reconnects                                                     | Offer import; reconcile; report conflicts                      |
| Cleanup                                                            | Only with the user's go, in a separate PR. Never automatic.    |

### 6.3 Records in 876

**Decision** (existing table, extended; D06, D14):

| Addition                                                                                                                     | Notes                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `projectId`; `number` scoped to the Plan (or to the project when no Plan)                                                    | Display `D08` within its Plan, `<PLAN-KEY>/D08` elsewhere. References store the canonical id, never the number or title.                                                                                                                                                                                                                                                    |
| `contextMarkdown`, `alternatives` JSON, `consequencesMarkdown`, `verificationMarkdown`                                       | ADR shape; existing `decisionMarkdown`, `rationaleMarkdown`, `status` stay. Only Context, Decision, Rationale and Status are always expected.                                                                                                                                                                                                                               |
| `DecisionRevision` (number, content, editor, createdAt)                                                                      | Edits are revisions. A changed **choice** supersedes. Accepting records the revision approved.                                                                                                                                                                                                                                                                              |
| `status`: `proposed` → `accepted` \| `rejected`; `accepted` → `superseded`                                                   | Agents propose; acceptance follows `decisionApproval` (exists). Proposing never authorizes implementation and never gates a launch.                                                                                                                                                                                                                                         |
| `decidedAt`, `decidedByUserId`/`ExecutionId`, `provenance` (`native` \| `imported`), `sourceRef`                             | Imported "accepted" = source assertion, shown as such until a person confirms                                                                                                                                                                                                                                                                                               |
| `DecisionReference` `{ decisionId, targetType, targetId, targetBlockId?, relation, pinnedRevision?, createdBy, provenance }` | Targets: plan/revision, phase, brief, execution, report, issue, goal, doc page/section, software entity, code path (repo + glob), PR, decision. Relations: `governs`, `implements`, `documents`, `supports`, `conflicts-with`. Tenant, existence and permission checks at the service; reverse lookup; dedupe. Reuse direct columns (`planId`, `phaseId`) where they exist. |

What decisions give the product (UI and agents):

- **Inline mentions** `[[decision:D08]]` in Markdown and a typed RichDoc reference node: hover card on desktop, sheet on mobile (number, title, status, the decision sentence, revision or supersession notice), keyboard and screen-reader accessible, nothing shown without read permission.
- **Embedded Decision blocks** in plans and docs that show the live record. Content is never copied as editable text.
- **Decision record page** (overview, content, related resources, history, implementation evidence, activity) and a project **decision log** (filter by status, plan, software area, author; supersede timeline).
- **Backlinks** everywhere: issues, docs, software entities and code paths show "Decisions that apply", answering "why is this like this?".
- **Brief context**: binding decisions inline, pinned to the revision in force (D13).
- **Reports propose decisions**: "Decisions taken"/"Deviations" become `proposed` Decisions for the orchestrator to accept or reject.
- **Impact on supersession**: lists linked docs, open briefs, issues, entities and verification for review. It never rewrites them.
- **Docs and software understanding** (D14): Progressive Docs pages cite decisions; supersession marks linked pages stale; `docs_check` reports pages linked to changed decisions; software entity pages list governing decisions.
- **Deterministic consistency checks** first (explicit conflicts, broken chains, missing targets, duplicate sources). Optional AI contradiction analysis later, never automatic.
- **Later**: decision explorer graph, "why" history, decision implementation coverage, ADR export.

**Brief** (D07): `size` (`small | medium | large`, nullable); `parentBriefId` and `parentSections` (block ids of the parent's cited sections) for child briefs; `position`. `kind` keeps meaning the type of work. Retries stay attempts on the same Brief (agent-delegation D08). Phase progress derives from Brief, Execution and verification state, with phase acceptance recorded separately by the orchestrator.

**Report**: no new entity. `artifactMetadata.sections` holds the semantic sections found. Status and result keep their existing meanings (no invented `canceled` result; cancellation is runtime state).

**Sections and outlines**: Plans and Briefs get outlines and section links from existing RichDoc block ids (`PlanFeedback.blockId` already uses them). Markdown-only content gets stable anchors at import or publication. Headings are not database rows.

### 6.4 Information contracts and templates (D08)

Templates are guidance artifacts (`kind: template`): `templates/plan`, `templates/brief`, `templates/brief-small`, `templates/decision`, `templates/shared-rules`, and report templates per role (`templates/report-implementation`, `-research`, `-review`, `-verification`, `-orchestration`; recovery is fixed by the daemon). Organizations, teams and projects override them like other guidance. A section is:

```ts
{ key: string, heading: string, synonyms: string[], use: 'required' | 'conditional' | 'recommended' | 'optional' | 'disabled', when?: string, purpose: string }
```

Defaults:

| Template                | Required                                                                                                                        | Conditional (with condition)                                                                                                                                                                                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Plan                    | Summary, Current evidence, Decisions (index), Phases, Out of scope, Resume guide                                                | Architecture (components change), Contracts and data model (interfaces/schema change), Failure handling, Editions (both affected), Risks and open questions, Release gate, Launch and review protocol (delegated)                                            |
| Brief                   | Goal, Scope (files you own / not in this brief), Done when, Verification, Report path                                           | Context (existing code to reuse), Decisions that apply (any exist; inline), Contracts (interfaces change), Data and migrations, Security boundaries, UI references, Agent-facing text (verbatim), Mandatory wording (target harness has a block, D09), Steps |
| Small brief             | as Brief, plus Steps                                                                                                            | as Brief. Contract: every step names file and function, no open choices, each "Done when" item is checkable by a command, parent sections cited exactly                                                                                                      |
| Report (implementation) | Outcome, Work performed, Changes (or "none"), Verification (command, result, observed / not run / could not run here), Not done | Contracts changed, Decisions taken / deviations, Out-of-scope edits, Notes for the orchestrator                                                                                                                                                              |
| Report (research)       | Outcome, Findings, Sources, Uncertainty                                                                                         | Recommendations                                                                                                                                                                                                                                              |
| Report (review)         | Outcome, Findings (severity, evidence, fix)                                                                                     | Fixes applied, Verification                                                                                                                                                                                                                                  |
| Decision                | Status, Context, Decision, Rationale                                                                                            | Alternatives considered, Consequences, Verification, Related resources                                                                                                                                                                                       |
| Shared rules            | Where you work, Read order, Hard rules, Verification you must record, Report template                                           | Host limits, Tests                                                                                                                                                                                                                                           |

Synonyms seen in real reports: "Outcome"/"Summary"; "Changed paths"/"Files by group" → Changes; "Checks"/"Verify"/"Exact lint command"/"Other verification commands" → Verification; "Deviations"/"Limits and scope decisions" → Decisions taken; "Remaining work"/"Undone" → Not done; "Further orchestrator"/"Orchestrator test handoff" → Notes for the orchestrator. Unknown headings are kept. Orchestrators add any sections they want (for example "Part 1 — Edge adapters").

**Completeness evaluator** (shared SDK function, used by import, `execution_report_submit` and the UI): it returns missing required information, missing conditional information, verification gaps and claims without evidence, as **non-blocking** findings. It never fails or relaunches a worker. Recovery reports are evaluated as "unavailable, not passed".

### 6.5 Import and export (Phase 07)

- `eight76 plans import <folder>` (and MCP `plan_import`): idempotent by `manifest.json` + repo-relative `sourceRef` + checksum. It creates or updates Plan + revision, PlanPhases, Briefs (size, scope, parent/child from `parent`/front matter or the `chunks/` mapping), Decisions (provenance `imported`) with references from `[[decision:…]]` and front matter, and Execution Reports when the Brief's Execution is known. A report whose front matter has a `worker` block creates an **imported Execution** on its Brief (identity source `report`, provenance `imported`; §18.3). Otherwise it **stages** the report for reconciliation. Optional folders become plan attachments; `tools/` is skipped. Conflicting edits (876 changed since the last import) are listed, not overwritten. It never deletes files.
- `eight76 plans export <plan>` writes the same folder from 876 (`plan_export` for `plan.md`, templates for the rest).
- Release check: importing a copy of `plans/agent-delegation` yields 1 Plan, its phases, every brief and chunk (chunks as child briefs), 18 decisions and every report (staged where executions are unknown), and a second import changes nothing.

### 6.6 Brief size and the Brief Context Builder (D07)

Size answers "how much judgment and context does this unit need?" The orchestrator sets it using this rubric; it is not computed:

| Size   | Rubric                                                                                                                                                                   | Detail level (default) | Typical route                    |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------- | -------------------------------- |
| small  | One concern in one package; a handful of named files and functions; no open design choice; every step and check spelled out; fits one worker session without re-planning | `exhaustive`           | Gemini Flash class, small models |
| medium | One module or package; design fixed by decisions, with some local judgment (helper placement, test shape); tens of files                                                 | `detailed`             | Sonnet / standard class          |
| large  | Cross-package or cross-service; needs architectural judgment within stated decisions; may itself be split                                                                | `detailed`             | Frontier class                   |

- `delegation.briefSizeLimits` maps model selectors (catalog family or key) to the largest size taken. Defaults are seeded values, editable. `delegate` refuses an explicit target below the brief's size (`projects/brief-size-exceeds-route`) and skips such routes when no target is given.
- Orchestrators assign targets first and split a phase into child briefs only when the chosen target needs it. A phase brief that a frontier worker can take stays whole.
- `brief_context` (the Context Builder) returns: the brief; its Goal; binding Decisions inline at the pinned revision; `00-shared-rules` (or the Plan's shared-rules guidance) once; the cited parent sections for child briefs; acceptance criteria; earlier phase reports' "Notes for the orchestrator"/"Not done" for dependencies; scope and forbidden paths; verification and docs duties; applicable harness/model guidance (D04, D09); and the preference snapshot (D13). Longer evidence is linked, not inlined.
- UI shows size as an S/M/L badge on briefs, the phase table and delegation status.

## 7. Model and harness guidance (D04, D15)

### 7.1 Edition placement (D15, user 2026-11-09)

"The specific settings feature I want to introduce to Cloud right now is adding additional guidance to specific AI models. Gemini models really need to be prompted differently. This feature would not go to Projects Community." Therefore:

- Model-specific guidance is a **Cloud-only feature** behind a new runtime capability `modelGuidance: boolean` on the existing `RuntimeCapabilities` (`sdk/src/delivery-capabilities.ts`), supplied by the `runtimeFeatures` provider. Community's `runtimeFeaturesLocal` returns `false`. Cloud's providers entry (Phase 13) returns `true`.
- With the capability off, the API refuses to create or revise guidance of kind `model-guide` (`projects/capability-unavailable`, existing code) and the resolver never returns `model-guide` entries. No model guidance exists or is delivered in Community.
- Harness-specific guidance (`harness-guide`, `applicability.harnesses`) already exists in both editions and stays shared. The Codex goal block (D09) is harness guidance and is therefore shared.
- The code lives in the Community repository (one public client, agent-delegation D14), gated by the server capability. That is the pattern already used for transcript upload. The alternative, a private `guidanceSources` implementation in the monorepo, was rejected for now: it needs a new seam and the hosted composition PRs only just landed (#941, #944).

### 7.2 One model identity

Raw model strings resolve through the existing catalog resolver `resolveCatalogModel()` (`apps/api/src/modules/ai-catalog/ai-catalog.resolver.ts`) to `{ canonicalModelKey, modelFamily, modelDeveloperOrgKey }`, with `recordObservation: false` so lookups never create observations.

A **model guide** (kind `model-guide`) targets three levels (D15):

- **developer** (`modelDevelopers`, for example `anthropic`, `google`): general guidance for all of a developer's models;
- **family** (`modelFamilies`; a trailing `*` matches by prefix, so `gemini-*` means all Gemini);
- **model** (`models`, canonical keys).

At least one level is required. Several guides can apply at once, for example `models/google` (developer), `models/gemini-flash` (family) and a guide for `gemini-3.8-flash-high` only (model). The server reads published guidance once per request and returns every match ordered developer → family → model, tagged `modelMatch`. Matching happens in three places, all server-side:

1. **The caller**: `guidance_resolve` with an `executionId` uses the Execution's `rawModelIdentifier`/`modelKey`; without an Execution the caller may pass `model`.
2. **Delegation targets**: `guidance_resolve({ targets: [{ harness?, model? }] })` returns, per target, `{ input, resolved: { harnessKey, modelKey, modelFamily } | null, guidance: [] }`. An unresolvable model gives `resolved: null` and warning `MODEL_UNRESOLVED`; no guidance gives `[]`. Never an error.
3. **The worker's assignment**: `brief_context` adds `modelGuidance` (cards + slugs) for the calling worker's own model, so a worker gets it without asking.

### 7.3 Content and administration (Cloud)

876's own model rules ("internal hosted version with all these additional features") are system-scope `model-guide` artifacts in the Cloud database, authored and released in Console → Server Guidance (on monorepo `main`). Phase 13 adds the kind and the `models`/`modelFamilies` fields to the Console editor. The first artifact, `models/gemini-flash` (text in `guidance/model-guides.md`), is created in Console after Phase 13 deploys.

### 7.4 Shared harness defaults (Community and Cloud)

`delegation.briefSizeLimits`: Flash families → small, standard → medium, frontier → large (typed values, shared). Shared `harness-guide` artifact: `harnesses/codex/goal` (D09; text in `guidance/harness-guides.md`). Prompting advice for Gemini Flash (implement only the named sections, never start the next brief, copy text verbatim, no `fn?.()` mock workarounds) is model guidance and therefore Cloud-only (`guidance/model-guides.md`).

## 8. Costly features (D10)

- The harness catalog gains feature entries `{ key, harness, costClass: 'standard' | 'premium', trigger?: { keyword?, flag?, setting? } }`. Initial entries (verified above): `claude-code:ultracode` (premium; keyword `ultracode`), `claude-code:ultrareview` (premium), `codex:goals` (standard; continues across turns), `codex:fast` (premium; verify), native subagents per harness.
- Policy `agents.features.<key>` (org/team/project, lockable; edition may lock): `allow | ask | disable`. Personal `agents.features.<key>` (user): `inherit | allow | ask | disable`. Effective = the more restrictive of the two. `inherit` means 876 neither enables nor disables the feature; the harness's own configuration decides. Defaults: premium features `disable` (policy), `codex:goals` `allow`.
- `ask` means the orchestrator asks the user before using it in this session.
- **Trigger guard**: guidance installation, brief rendering and the `delegate` prompt builder strip or refuse known trigger keywords for features that are not allowed (a test asserts no seeded text contains `ultracode`).
- `delegate` refuses disallowed premium arguments (`projects/feature-not-allowed`). Observed launches are noticed, not blocked. 876 never edits a harness's local configuration.
- Related routing keys: `delegation.maxDepth` (lineage depth; existing bound becomes configurable), `delegation.maxConcurrentWorkers` (daemon admission), `delegation.autoFallback` (`once` (current behaviour) | `never`).

## 9. Preferences (D01, D02)

### 9.1 Scopes, kinds and resolution

- Scopes: user → project → team → organization → (profile seed) → default; broader locks win; `edition` supplies locks only (entitlements, for example "premium features unavailable on this plan").
- **Advisory** keys (authoring, naming, style) sit below user and repository instructions (principle 1). **Enforced** keys (models, features, budgets, storage, maxDepth) are checked by the server and are never bypassed by a user's narrower value; they exclude the `user` scope unless they are personal choices within a ceiling (features).
- `PreferenceValue` gains `revision` and an audit table; writes use optimistic concurrency (`expectedRevision`). The effective response is `{ key, value, source, sourceScopeId, lockedBy, enforced, revision }`.
- Definitions gain `module` (owning module from the module catalog), `group`, `label`, `agentVisible`, `enforced`, `editions`, `requiresFeature`. Cloud modules register extra definitions through a new `preferenceDefinitions` extension slot; they cannot redefine Community keys.

### 9.2 Initial catalog (Phase 01)

| Key                                                           | Values / default                                                                                                          | Scopes                   | Kind                                            |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------ | ----------------------------------------------- |
| `writing.style`                                               | `model-discretion` \| `concise` \| `detailed` \| `custom` (custom = `preferences/writing-style` text); `model-discretion` | org, team, project, user | advisory                                        |
| `plans.detailLevel`                                           | `adaptive` \| `detailed` \| `exhaustive`; `detailed`                                                                      | org, team, project       | advisory                                        |
| `briefs.detailLevel`                                          | same; `detailed` (small briefs always `exhaustive`)                                                                       | org, team, project       | advisory                                        |
| `briefs.requireGoal`                                          | boolean; `true`                                                                                                           | org, team, project       | advisory                                        |
| `reports.style`                                               | `adaptive` \| `structured` \| `strict`; `adaptive`                                                                        | org, team, project       | advisory                                        |
| `planning.phaseNumbering`                                     | `numeric` \| `alphabetic`; `numeric`                                                                                      | org, team, project       | advisory                                        |
| `planning.repoStorage`                                        | `ask` \| `during-work` \| `permanent` \| `never`; `ask`                                                                   | org, team, project       | enforced                                        |
| `planning.repoFolder`                                         | path; `plans`                                                                                                             | org, team, project       | advisory                                        |
| `planning.recordsIn876`                                       | `always` \| `when-reachable` \| `never`; `when-reachable`                                                                 | org, team, project       | advisory                                        |
| `planning.useGoals` / `useCycles` / `useMilestones`           | boolean; from `agentFeatures` / `false`                                                                                   | org, team, project       | advisory (clamped by org feature)               |
| `delegation.models.allowed` / `denied`                        | model selectors; `[]`                                                                                                     | org, team, project       | enforced                                        |
| `delegation.briefSizeLimits`                                  | selector → max size; seeded                                                                                               | org, team, project       | enforced                                        |
| `delegation.maxDepth`, `maxConcurrentWorkers`, `autoFallback` | §8                                                                                                                        | org, team, project       | enforced                                        |
| `agents.features.<key>`                                       | §8                                                                                                                        | org, team, project; user | enforced ceiling + personal                     |
| `usage.tracking`                                              | `on` \| `off`; `on`                                                                                                       | org, project, user       | enforced (privacy)                              |
| `usage.caution`                                               | `normal` \| `careful`; `normal`                                                                                           | org, project, user       | advisory                                        |
| `usage.budget`                                                | `{ period, amount, currency, warnAtPercent[], mode: 'warn' \| 'block-delegation' } \| null`                               | org, team, project       | enforced where 876 launches; advisory otherwise |
| `liveView.include`                                            | work intents; all                                                                                                         | org, project, user       | display filter                                  |

Prose preferences stay guidance (`preferences/phase-naming` exists; `preferences/titles`, `preferences/writing-style`, `preferences/brief-detail` seeded). `preferences/brief-detail` says: plans and briefs record every design and architecture choice, every answered question and every decision; small briefs are written for less capable workers and leave nothing implicit.

### 9.3 Provisioning per edition

| Step                         | Community                                                 | Cloud                                                                                 |
| ---------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Definitions and defaults     | Code (`sdk/src/preferences`)                              | Same code (pinned Community commit) + Cloud module definitions via the extension slot |
| Organization creation        | Local org init applies a **profile** (default "Standard") | Hosted provisioning applies the selected profile (e.g. "Detailed Engineering")        |
| Everyday reads and writes    | Projects API, local DB                                    | Projects API, Cloud DB; Console edits through the same API (no copy)                  |
| Locks from plan/entitlements | none                                                      | `edition` lock source from the providers entry (Core entitlements)                    |
| Harness/model guidance packs | user-authored                                             | 876-authored in Console → Server Guidance                                             |
| Migration CE → Cloud         | `eight76 preferences export` (non-secret, no usage data)  | `import` into the new org                                                             |
| Onboarding questions         | later Issue                                               | later Issue (storage, phase naming, models, budget at signup)                         |

Profiles are data (`sdk/src/preferences/profiles.ts`): named bundles of values applied once at org creation. Later default changes never reset existing overrides.

## 10. Usage capture (D11)

### 10.1 How T3 Code does it (read from `pingdotgg/t3code`, 2026-11-09)

- **Usage plane**: scans each harness's local session history (Claude Code, Codex, Grok transcripts; OpenCode SQLite; Antigravity DBs; Pi, Muse; Cursor via its account API) into buckets per day or hour × provider × model: uncached/cached input, cache creation, output, reasoning (a subset of output), `costUsd`, cache savings, Fast/Ultrafast premium, `costSource` (`providerReported | modelPriced | unpriced`), records and sessions. Sources are fingerprinted `{ hostId, provider, homePath, volumeId }` so shared homes count once. Pricing is automatic, with per-model overrides, "map to", and an include/exclude filter. Figures are labelled "API-equivalent, not your bill".
- **Limits plane**: subscription windows (5-hour session, weekly, model-scoped weekly, monthly) with `usedPercent` and `resetsAt`, read from the harness SDK/app-server and pooled per provider across accounts.
- **Product telemetry** is separate (privacy-limited events, main-agent totals only).

### 10.2 What 876 does

- **`UsageObservation`** (new): `{ tenantId, executionId, runId?, projectId, userId?, harnessKey, modelKey, routeKey?, source ('live-event' | 'history-scan' | 'client-report'), sourceEventId, sourceFingerprint, inputTokens, cachedInputTokens, cacheWriteTokens, outputTokens, reasoningTokens, reportedCost?, quality ('reported' | 'derived' | 'estimated' | 'unavailable'), observedAt }`, unique `(tenantId, source, sourceEventId)`. A live event and a later scan of the same turn share the native turn/message id as `sourceEventId`, so they count once.
- **`ExecutionUsage`** (exists) becomes the per-execution rollup of its observations, plus `calculatedCost` and a `pricingVersion` reference to the `AiModelRoutePricing` row used. `reportedCost` is never overwritten.
- **Parent/child**: each Execution counts only its own observations. Run and parent totals sum children explicitly; a provider's cumulative parent total that already includes subagents is recorded with `quality: 'derived'` and excluded from sums (a test covers it).
- **Readers**: the daemon reads Claude Code and Codex history for executions it launched or watches (paths from Phase 09 runtime-binding metadata), at exit and every 10 min. Other harnesses come later behind adapters. It never estimates tokens from text.
- **Limits**: `AgentLimitSnapshot { tenantId, hostId, harnessKey, accountRef (hashed), windowKind, scopeModel?, usedPercent, resetsAt, observedAt }`. Route health keeps owning "suspended until". Preflight uses snapshots to prefer healthier routes under `usage.caution`.
- **Privacy**: `usage.tracking` off means no history reads. Account identifiers are hashed. Usage from a personal subscription is attributed to the user and visible to the organization only as totals for org-tracked executions, never as account details. Raw prompts and credentials are never stored in the ledger.
- **Reads**: `GET …/usage/summary?since&until&groupBy=day|model|harness|project|user|run` and MCP `usage_summary` (totals + current limit snapshots). Labels always distinguish measured tokens, estimated cost, provider-reported cost and subscription limits. Billing owns real charges.
- **Budgets**: `usage.budget` warnings become notices (`usage.budget-warning`). `mode: 'block-delegation'` refuses new `delegate` launches once exceeded; it is advisory for anything 876 does not launch.
- **Codex goals**: the goal's `tokensUsed` is read with the session and stored as an observation detail. A goal token budget from preferences is a later Issue.

## 11. Delivery to agents (D03)

- **Startup**: `guidance_resolve` returns agent-visible preferences. The MCP prints one compact line, for example: `Project settings: goals on · cycles off · milestones off · plans in repo: ask · style: model discretion · briefs: detailed · costly features: none · usage: careful`.
- **Operation boundary**: `briefs_create`/`briefs_update` results and `brief_context` carry the brief contract (template, detail level, size limits, mandatory wording); `execution_report_submit` results carry completeness findings; `plan_create` carries the plan contract; `delegate` carries target guidance. Nothing else is pushed at session start.
- **Inspection**: `preferences_resolve` read tool (full profile only) for debugging and UI-less users.
- **Changes**: a preference write advances the org's `GuidanceVersion`, so MCPs announce "Preferences updated" within 60 s. Running Briefs keep their snapshot (D13).
- **Offline**: the daemon caches the last resolve per org/project; bundled defaults apply otherwise. Settings are never written into repository or harness files.

## 12. Repository instructions and skills (D12)

Storing CLAUDE.md, AGENTS.md, GEMINI.md, `.agents/rules/*`, `.agents/skills/*` and similar files in 876 now, ahead of cloud agents, fits this run as **one small, archive-only phase**. The storage foundation exists (PR #99).

- `eight76 guidance import-repo [--project]` reads those files at the current `HEAD` and upserts project-scope guidance artifacts (`kind`: `core` for root charters, `rule`, `skill`; `sourceMode: 'mirrored'`; repository, path, revision, checksum). Re-running updates changed files only. It runs a secret scan and refuses files with findings.
- **Delivery off**: the resolver excludes `mirrored` artifacts from delivery to agents (the agent already reads the real files in that repo), so nothing is duplicated. They are visible in the project's Guidance page with "mirrored from <repo>@<sha>".
- Later run (separate plan): two-way rules, drift alerts, delivery to cloud agents that have no checkout, skill installation, and marketplace.

## 13. Phases

Every phase has a phase brief (`briefs/NN-slug.md`, the source of truth for design and contracts). Phases are implemented through child briefs (`briefs/NNa-slug.md`, size S or M), each small enough for Gemini 3.8 Flash. A child brief names exactly which files and functions to change, the code to write, the tests, and the "done when" checks. Child briefs for Wave 1 are written now. Child briefs for Waves 2 and 3 are written by the orchestrator right before each phase starts, against the code the earlier phases actually produced, so that every file and function name in them exists (runbook §4).

| #   | Phase brief                        | What                                                                                                                                                                                                                 | Wave | Depends on     | Size | Child briefs                                                                                |
| --- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | -------------- | ---- | ------------------------------------------------------------------------------------------- |
| 00  | (orchestrator, no brief)           | All agent-facing text (`guidance/`), edition feature map doc, AGENTS.md routing row, runbook, shared rules, briefs, report watcher. Report `reports/00-orchestrator-setup-report.md`.                                | 1    | —              | —    | —                                                                                           |
| 01  | `01-preference-registry.md`        | `user` scope, revisions + audit + concurrency, definition metadata, advisory/enforced, profiles, edition locks, `preferenceDefinitions` slot, §9.2 catalog, permissions, version bump on write                       | 1    | —              | L    | 01a schema · 01b SDK catalog + resolver · 01c API · 01d locks + slot                        |
| 02  | `02-model-guidance.md`             | Cloud-only model guidance (D15): `modelGuidance` capability, kind `model-guide`, `models`/`modelFamilies`, caller and target matching, `brief_context.modelGuidance`, MCP `guidance_resolve` inputs                  | 1    | —              | M    | 02a SDK contracts · 02b API · 02c MCP                                                       |
| 03  | `03-information-contracts.md`      | Seed templates and preference texts (verbatim from `guidance/`), Codex goal harness guide, SDK completeness evaluator replacing `reportContract()`, findings on report submit, trigger-word test                     | 1    | 00             | M    | 03a seeds · 03b evaluator                                                                   |
| 04  | `04-decisions.md`                  | Decision fields, plan-scoped numbers, `DecisionRevision`, `DecisionReference` + reverse lookup, `[[decision:…]]` parsing, status rules, impact list, consistency checks; SDK + MCP                                   | 1    | —              | L    | 04a schema + numbering · 04b revisions + service · 04c references · 04d impact, checks, MCP |
| 13  | `13-cloud-model-guidance.md`       | Monorepo: hosted `runtimeFeatures` provider with `modelGuidance: true`; Console editor kind `model-guide` + fields; Community pin bump                                                                               | 1    | 02 merged      | M    | 13a provider · 13b Console · 13c pin                                                        |
| 14  | `14-edition-feature-map.md`        | Typed edition feature map (D18) in the SDK, generated doc check, capability consistency test                                                                                                                         | 1    | 00, 02         | S    | 14a                                                                                         |
| 05  | `05-briefs-and-context.md`         | `Brief.size`, `parentBriefId`/`parentSections`, phase progress, preference + decision snapshots (D13), Brief Context Builder, operation-boundary contracts                                                           | 2    | 01, 03, 04     | L    | written before Wave 2                                                                       |
| 06  | `06-routing-and-features.md`       | Model allow/deny, size limits, feature catalog + tri-state policy, trigger guard, delegation limits, Codex goal instruction + verification                                                                           | 2    | 01, 05         | M    | written before Wave 2                                                                       |
| 07  | `07-folder-import-export.md`       | `eight76 plans import/export`, MCP `plan_import`, manifest, staging, imported executions from report front matter (§6.5)                                                                                             | 2    | 04, 05         | M    | written before Wave 2                                                                       |
| 09  | `09-attribution-and-run-naming.md` | Per-Execution changed files (`RepositoryChange.executionId`), commit mapping, descriptive Run titles (D16)                                                                                                           | 2    | —              | M    | written before Wave 2                                                                       |
| 11  | `11-repo-instructions-archive.md`  | §12 importer, mirrored-not-delivered rule, secret scan                                                                                                                                                               | 2    | 01             | S    | written before Wave 2                                                                       |
| 08  | `08-usage-foundation.md`           | `UsageObservation`, rollup, pricing version, daemon readers, `AgentLimitSnapshot`, summary API + MCP, budget notices, privacy                                                                                        | 3    | 01, 09         | L    | written before Wave 3                                                                       |
| 10  | `10-decisions-docs-software.md`    | Decisions ↔ Progressive Docs staleness and `docs_check`; software entity governing decisions (D14)                                                                                                                   | 3    | 04             | M    | written before Wave 3                                                                       |
| 12  | `12-ui.md`                         | Settings pages from definitions; decision chips, hover cards, blocks, record page, log, backlinks, impact view; outlines; S/M/L badges; live view filter; Run titles in UI                                           | 3    | 01, 04, 05, 09 | L    | written before Wave 3                                                                       |
| 16  | `16-profiles-and-edition-locks.md` | Preference profiles applied at organization creation, the `edition` lock source (`preferenceDefaults` provider capability), and the `preferenceDefinitions` extension slot for Cloud modules (moved out of Phase 01) | 3    | 01             | M    | written before Wave 3                                                                       |
| 15  | (orchestrator)                     | Install-check of every agent-facing text, docs (`docs/architecture/projects-preferences.md`, domain model, MCP agent guide), final report, Cloud follow-up spec                                                      | 3    | all            | M    | —                                                                                           |

Numbering is by subject, not order of execution; waves give the order (runbook §2).

**Release gate**: unit suites in touched SDK/API/MCP/CLI modules; MCP and CLI typecheck (web/API/SDK types not checkable on this host); delivery-db integration tests for decisions, references, import and usage dedupe; the `plans/agent-delegation` import check (§6.5); one real `codex exec` child that creates a goal, verified from its session record; the agent-delegation incident replay suite still passes; the edition feature map test passes.

## 14. Issues to file in 876 when it is reachable

Goal "Preferences and planning records" with one Issue per phase (01–12), plus:

- Fold `ProjectDevelopmentPolicy` and `agentRoutingPolicy` into the catalog (clean cut).
- Repository instructions: delivery to cloud agents, two-way sync, drift alerts, skills install (D12 follow-up).
- Hosted onboarding questions for preferences.
- Codex goal token budget from preferences.
- Usage readers for OpenCode, Antigravity, Cursor (account API), Gemini, Grok.
- Usage dashboards (Cloud first), decision explorer graph, "why" history, decision implementation coverage, optional AI contradiction review.

## 15. Out of scope

- Monorepo work other than Phase 13 (profiles, entitlement locks, dashboards and onboarding are specified in Phase 15's report).
- Migrating existing policy columns into the catalog.
- Repository-instruction delivery and sync (D12 follow-up).
- Billing, invoices or real charges.
- A generic document editor or Visual Plans rewrite.
- Deployment and production migrations (need the user's go).

## 16. Risks and open questions

| Risk / question                                                                                 | Mitigation / owner                                                                                             |
| ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Preferences and guidance overlap confuses authors                                               | D01 rule in UI and docs: "a choice → setting; wording → guidance"                                              |
| A server preference contradicts a repository AGENTS.md                                          | Advisory keys yield to local instructions (principle 1); enforced keys are only those 876 enforces itself      |
| Prompt-driven Codex goal not created                                                            | Verified from the session record; reported in the delegation status; app-server/T3 path uses `thread/goal/set` |
| Trigger words drift upstream (new keywords)                                                     | Feature catalog is data with `trigger.keyword`; the guard and test read it                                     |
| Harness history formats change                                                                  | Adapter per harness with version-tagged fixtures; null fields on parse failure                                 |
| Plan-scoped decision numbers are ambiguous across plans                                         | Canonical ids stored; `<PLAN-KEY>/Dnn` outside the plan; hover shows the plan                                  |
| **Open (user):** hiding research sessions on the live view: display only, or also not recorded? | Plan: display filter only (recording always on)                                                                |
| **Open (user):** default `planning.repoStorage` for your own projects                           | Plan default `ask`; your projects could use `during-work`                                                      |
| **Open (user):** budget `block-delegation` mode on by default for orgs with a budget?           | Plan default `warn`                                                                                            |

## 17. Resume guide

1. `cd /root/projects/876-projects && git switch feature/preferences-and-planning-records && git status`.
2. Read `runbook.md` §5 (status table): it says which phase is current, what is accepted and what is next.
3. Read this file, then `decisions/`, then the reports in order. The last report's `## Orchestrator review` says what is next.
4. If you are the orchestrator, restart the watcher in the background: `plans/preferences-and-planning-records/tools/report-watch.sh watch` (runbook §6).

## 18. Run structure and attribution (D16)

876 Projects is the AI attribution, software understanding and project management layer. Every piece of this run must map to a record that answers "what was done, by which agent and model, under which phase and brief, with which files and commits, and why".

### 18.1 What each thing is called

| What happened in this session                         | 876 record                                                                                                          | Attribution captured                                                                          |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| The whole effort ("preferences and planning records") | **Goal** (outcome) + one **Issue** per phase + one **Plan** (this file; revisions = plan versions)                  | Plan revision author = orchestrator Execution                                                 |
| Doing the work on one branch                          | **Run**, titled after its outcome ("Preferences and planning records"), never "Run 1"                               | Run → Plan revision pinned; base/head revision; working branch                                |
| Phases 00–15                                          | **PlanPhase** (persistent, survives Runs) + **RunStep** per Run (progress)                                          | Phase acceptance by the orchestrator                                                          |
| A phase brief and its child briefs                    | **Brief** (phase brief) and child **Briefs** (`parentBriefId`, size)                                                | Brief author = orchestrator Execution; preference + decision snapshot (D13)                   |
| This orchestrator session                             | Root **Execution** (role orchestrator; harness `claude-code`, model `claude-opus-5-5`, effort high)                 | Authored Plan, Decisions, Briefs, guidance texts; reviews; commits                            |
| One worker launch (agy2 on child brief 01a)           | Child **Execution** (`parentExecutionId` = orchestrator; Brief = 01a; harness `agy`, model `gemini-3.8-flash-high`) | Lineage, model identity from the AI catalog, start/end, exit, usage (Phase 08)                |
| A fix by Sonnet or agy                                | Another Execution on the **same Brief** (an attempt, agent-delegation D08), with a continuation note                | Same as above; the report's "Fixes" section                                                   |
| A report in `reports/`                                | **ExecutionReport** on that Execution                                                                               | Worker line + front matter                                                                    |
| A choice D01–D18                                      | **Decision** (plan-scoped `D01`…, revisions, references)                                                            | Decided by orchestrator Execution; accepted by the user where stated                          |
| Files a worker changed                                | **RepositoryChange** with `executionId` (Phase 09) + changed paths                                                  | Per-Execution diff against its baseline (the daemon already computes it for recovery reports) |
| A phase commit                                        | **RepositoryChange** with `headRevision` = commit SHA, linked to the Executions whose changes it contains           | Commit ↔ Executions ↔ models; git history stays free of AI attribution lines (user rule)      |
| The PR                                                | Development link (exists)                                                                                           | PR ↔ Run ↔ Issues                                                                             |

### 18.2 Why it showed "Run 1 / Run 2"

`Run.number` counts Runs per Issue, and several surfaces display the number instead of the title. Phase 09 makes the title required and descriptive (default: the Plan title, else the Issue title), and every surface shows the title, with the number only as a suffix where two Runs of one Issue need telling apart. Orchestrator guidance (`guidance/orchestrator-defaults.md`) says to name Runs after their outcome.

### 18.3 This run, before Phases 07 and 09 exist

The run is tracked in this folder. Attribution is captured so that it can be imported later without guessing:

- Each report starts with YAML front matter `{ brief, status, result, worker: { harness, account, model, effort }, started, ended, attempt }` (shared rules §8).
- `runbook.md` §5 records each attempt (brief, worker, start and end, verdict, commit SHA).
- Each accepted phase is one commit whose message names the phase (`feat(preferences): … (phase 01)`). `runbook.md` maps commit → phase → attempts.
- Phase 07's importer reads that front matter. A report with a `worker` block creates an **imported Execution** (identity source `report`, provenance `imported`) on its Brief, and the attempts from the runbook become separate imported Executions. A report without one is staged. Phase 09's commit mapping is then run once over the branch's phase commits.

### 18.4 Storage copy in 876 (user, 2026-11-09)

876 is not used to track this run, but the plan, decisions and briefs are copied into 876 Projects so they are stored there. Records created: Goal, Issue (one per the whole run), Plan (body = this file), PlanPhases 00–15, Decisions D01–D18 (plan-scoped), a Run titled "Preferences and planning records", and one Brief per phase and child brief (body = the file). Their ids are recorded in `runbook.md` §7. The repository files are the working copies until Phase 07 can import and reconcile them.

## 19. Edition feature map (D18)

AIs must know which features are shared, Community-only or Cloud-only, without rediscovering it. The single source is a typed map in the SDK (`sdk/src/product/editions.ts`, Phase 14):

```ts
type EditionAvailability = 'shared' | 'community-only' | 'cloud-only'
type EditionFeature = {
  key: string // e.g. 'model-guidance'
  availability: EditionAvailability
  gate:
    | { kind: 'module'; module: string }
    | { kind: 'capability'; capability: keyof RuntimeCapabilities }
    | { kind: 'provider'; provider: string; value: string }
    | { kind: 'none' }
  owner: string // code path that owns it
  summary: string // one sentence for agents and docs
}
```

- `docs/architecture/editions-feature-map.md` (written by the orchestrator in Phase 00) explains the rules and lists the current features. Phase 14 adds a test that the Markdown table equals the typed map, so the doc cannot drift.
- A test asserts that every `capability` gate names a real `RuntimeCapabilities` field, that Community's `runtimeFeaturesLocal` returns `false` for every cloud-only capability, and that every cloud-only module key is absent from the Community module catalog defaults.
- `AGENTS.md` gets one routing row: edition boundary work starts at `docs/architecture/editions-feature-map.md`. Adding or moving a feature updates the map in the same change.
- Cloud-only features at the time of writing: Time Tracking, Project Finance, Client Portal (modules), transcript upload, remote continue, cloud runners (capabilities), model guidance (capability, D15), Console administration, Labs. Community-only: local and OIDC authentication providers, disk storage, Docker self-host packaging. Everything else is shared.

## 20. Orchestrator notes (handoff to the next session)

The user continues this run in a new orchestrator session. Read this section first, then `runbook.md`.

### Standing rules (user instructions, 2026-11-08/09)

- **Review and commit each phase.** When a phase's last child brief is accepted, commit exactly that phase's files, reports and plan or runbook edits in one commit. Stage by explicit paths, never `git add -A`. Message `<type>(<scope>): <summary> (phase NN)`, with no AI attribution lines. Push the branch right after. **Only the phase in progress stays uncommitted.**
- **Monitor for reports.** Keep `tools/report-watch.sh watch` running in the background whenever a worker may be running (runbook §6). Act on `REPORT READY` and `IDLE`. Check at most every 10 minutes, and message the user only on a report, exit, stall or failure.
- **Review every report** with the runbook §4 protocol: diff, scope, text equality with `guidance/`, run the "Done when" commands yourself, then append `## Orchestrator review` and update runbook §5. Never read worker logs or transcripts; judge by the diff and checks.
- **Fixes:**
  - small: fix them yourself;
  - non-critical: launch `agy` (the default account, not agy2) as a continuation of the same brief;
  - critical (security, edition boundary, data migration, wrong contract): Claude Code Sonnet subagent at **medium** effort, given only the brief path plus a continuation paragraph.
- **The user launches agy2 manually** for implementation briefs. Do not launch agy2. Tell the user which brief is next after each acceptance.
- **Only the orchestrator writes agent-facing text** (D17). Any missing text goes into `guidance/` first, then is installed by a worker or by you.
- **Do not use 876 Projects to track this run.** It stores copies only (§18.4, runbook §7).
- Host limits: no `tsc` for web/API/SDK and no Next or Docker builds (shared rules §4). Only one writer per tree, except Phase 13 in the monorepo.

### State at handoff (2026-11-09, end of the planning session)

Done (Phase 00, committed as the phase 00 commit; report `reports/00-orchestrator-setup-report.md`):

- `plan.md` revision 3, decisions D01–D18, `runbook.md`, `briefs/00-shared-rules.md`, `tools/report-watch.sh`.
- All agent-facing text in `guidance/`: orchestrator and worker defaults, templates and contract data, preference texts, Codex goal harness guide, Gemini model guide (Cloud), tool and parameter descriptions for every phase, error messages, runtime text.
- `docs/architecture/editions-feature-map.md` and the `AGENTS.md` routing row (D18).
- Phase briefs **01, 02, 03, 04, 13, 14** and child briefs **01a–01d, 02a–02c, 03a–03c, 04a–04e, 13a–13c, 14a** (all of Wave 1).
- Monorepo PRs: #941 was already merged; #942 was closed because its commits were already on `main` through #944. #108 (self-host Docker) and #81 (stale, conflicting) were left open.

**Still to write, in this order**, before the briefs that need them are launched:

1. Child briefs **04b, 04c, 04d, 04e** (design is complete in `briefs/04-decisions.md`; confirm file and function names against the code after 04a lands).
2. Phase brief **14** and child brief **14a** (edition feature map in code; plan §19, D18). The doc already exists, so the test must compare against it.
3. Phase brief **13** and child briefs **13a** (hosted `runtimeFeatures` provider: add `runtimeFeatures` to `HostedProviderSet` in `packages/projects-hosted/src/providers/entry.ts` on monorepo `origin/main`, with `modelGuidance: true` and the other capabilities `false` until their Cloud work exists), **13b** (Console editor `apps/console/src/app/(app)/apps/[slug]/guidance/_components/guidance-editor.tsx`: kind `model-guide` and three list fields `modelDevelopers`, `modelFamilies`, `models`, next to the existing `harnesses` field), and **13c** (pin bump to the accepted Community commit with `scripts/projects-source.mjs`, the vendored SDK refresh, and `pnpm check:projects-sdk-drift`). Then create the `models/gemini-flash` model guide in Console (`guidance/model-guides.md`).
4. Phase briefs **05, 06, 07, 08, 09, 10, 11, 12, 16**, with child briefs written just before each wave, against the code earlier phases produced.
5. The **876 storage copy** (§18.4): create the records and fill runbook §7. Wait until Wave 1's briefs are final, so the copy is not immediately stale.

### Known pitfalls

- The Goals feature filter matches any "goal" word. Phase 03b exempts `template`, `harness-guide` and `model-guide` kinds. Until then, do not rely on those guides reaching organizations with Goals off.
- Claude Code's `ultracode` keyword is on by default. Never put trigger words into briefs, prompts or seeded text (`guidance/harness-guides.md` §Trigger words).
- `codex exec` has no goal flag. The goal comes from the prompt line plus `create_goal`, and must be verified from the session record (D09).
- The hosted API extension entry must export the same `ApiExtensions` shape. Phase 16's new slot needs a matching monorepo change in the same wave.
- `preference_values` has a CHECK constraint on `scope_type`. 01a replaces it; do not skip that step when reviewing.

### Brief-writing rule (user, 2026-11-09)

A phase that is split into child briefs gets a **short index file only**: goal, the decisions that apply (ids plus the binding line), the child brief table (file, what, worker), the order, and the phase-level "done when". All implementation detail (context, contracts, code, tests) lives **once**, in the child briefs. A phase that is not split gets one detailed brief and no index. Phases 01–06, 09, 13 and 14 were written before this rule and duplicate detail between the phase file and its children; they are left as they are, and the **child briefs are authoritative** where the two differ. Phases 07, 08, 10, 11, 12 and 16 follow the rule.
