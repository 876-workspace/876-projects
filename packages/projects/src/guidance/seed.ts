import core from './core-source.json'
import bootstrap from './generated-bootstrap.json'
import {
  guidanceApplicabilitySchema,
  guidanceArtifactInputSchema,
  guidanceRevisionInputSchema,
} from '../types/guidance'

const guides = [
  {
    slug: 'projects-setup/managed-block',
    name: 'Managed repository entrypoint block',
    kind: 'reference',
    enforcement: 'optional',
    summary:
      'Exact managed entrypoint bytes for manual installation. Prefer 876 projects init for marker-safe installation and drift checks.',
    body: bootstrap.managedBlock,
  },
  {
    slug: 'projects-setup/core-contract',
    name: 'Managed local Core file',
    kind: 'reference',
    enforcement: 'optional',
    summary:
      'Exact generated Core file bytes for manual installation. Put customer additions elsewhere; prefer 876 projects init and doctor.',
    body: bootstrap.coreFile,
  },
  {
    slug: 'projects-core',
    name: 'Projects mandatory contract',
    kind: 'core',
    summary:
      'Projects tracking and verified Live presence are mandatory. Intake before authorized work. Preserve user authorization, real identity, actionable Tasks and truthful evidence. Failures require disclosure and active non-blocking repair. Guidance cannot replace tool correctness, authorization or observed runtime activity.',
    body: core.coreMarkdown,
  },
  {
    slug: 'projects-live-presence',
    name: 'Observed Live presence',
    workIntents: [
      'implementation',
      'review',
      'verification',
      'documentation',
      'reconciliation',
    ],
    summary:
      'Runtime presence is observed out of band. Healthy observer-owned executions require zero model heartbeat or lease calls. Read narrow runtime state only for explicit assertions, deterministic degraded warnings or observability work. Load legacy guidance only when runtime state explicitly selects legacy mode.',
    body: `# Observed Live presence\nThe runtime adapter observes native session activity out of band and owns observer health and transport renewal. Healthy observer-owned sessions need zero model heartbeat or lease calls. Never add presence verification, observer repair or tracking reconciliation as semantic todos unless observability is the assigned work.\n\nRead execution_runtime_state_get only for an explicit presence assertion, a deterministic degraded-telemetry warning, or assigned observability work. Missing runtime state is unknown, never permission to start a lease loop. Load .agents/rules/876-projects-legacy-presence.md only when the runtime explicitly selects legacy fallback. Never fabricate presence, borrow unrelated processes or use sleeping holders.\n\nNative identity, observer health, runtime activity and Projects lifecycle remain separate. Telemetry loss cannot complete or fail a Run, and runtime evidence cannot satisfy semantic verification. On degraded telemetry perform one bounded trusted repair, preserve the gap and continue authorized work.`,
  },
  {
    slug: 'projects-tasks',
    name: 'Actionable Tasks and stage reconciliation',
    workIntents: ['implementation', 'documentation'],
    summary:
      'Maintain todos before substantive work. Use the exposed native tool; otherwise disclose and use Projects Tasks. Sync stable external IDs with the registered HarnessSession ID and authoritative snapshots, then read back. Tasks describe actions/results; Steps describe stages. Reconcile meaningful transitions and status replies; never count historical attempts or use heartbeats as progress.',
    body: `# Tasks and stages\nEvery authorized task needs a maintained checklist, even short/solo work. Native todos are preferred. Absence of a native tool changes the mechanism, not the requirement; use Projects Tasks and disclose the limitation. For implementation, call run_tasks_sync at intake and meaningful transitions using stable externalTaskIds, harnessKey, the registered HarnessSession ID in source.sessionId, and a distinct listId for this assignment. Read run_tasks_list before edits and after changes. Use at most 100 tasks and two concurrently in progress; default to one.\n\nTitles use natural human language naming the concrete action or result, with no ordinal Pass/Phase wrappers and no phase, stage, or step labels in the title. Preserve IDs and completed work when refining scope. Split independently verifiable results before a broad task hides progress. Steps are workflow stages, not a second progress denominator. Implementation, verification and release gates remain distinct when required. Start current work before doing it; mark complete only with evidence.\n\nBefore progress/status replies compare tasks, Steps and actual work. Read back changed snapshots and stage state. Report completed/total checklist counts without claiming overall acceptance. If the user reports misleading counters, inspect current task attempts, repair missing transitions or umbrella tasks, and verify rendered UI before claiming a projection fix. No-op snapshots and heartbeats never reset meaningful-work clocks. Tool failures require active recovery and preserved pending transitions.`,
  },
  {
    slug: 'projects-implementation',
    name: 'Implementation intake and completion',
    workIntents: ['implementation', 'documentation'],
    summary:
      'Reuse one coherent Issue and its current Plan. Prepare with exactly one implementNow item, start the actual session, create/resume Run, register Execution, sync Tasks before edits. Use authoritative lifecycle capabilities. Record Reports, verification and known links. Finish actual work before runs_complete with finalizingExecutionId, then complete root and stop presence.',
    body: `# Direct implementation\nUse one focused Issue lookup and plausible matches, not whole-workspace discovery. development_work_prepare is the canonical implementation intake; exactly one item may implementNow. Preserve returned intent and trackingWarnings in development_session_start. Session registration alone does not start work. Bind the actual session and runtime identity, create or resume the eligible Run with explicit executionPattern, create the actual queued Execution and transition it running. Read server lifecycle capabilities; never guess allowed transitions. Record current Plan revision, real Steps and known development links before edits. Sync and read Tasks. Runtime adapters own presence out of band.\n\nA native session may sequentially perform many assignments; keep each coherent assignment's Issue, Run and checklist distinct. Planning authorization is not implementation authorization. Do not create Runs merely to make planning visible. Preserve unknown legacy attribution and original descriptions.\n\nAt checks move the Run into verifying, start verification tasks/Step and record pending/pass/fail evidence. Submit execution Reports with results, files, decisions, verification, documentation impact and unresolved gates. Reconcile touched software/documentation evidence through supported capabilities and known branch/commit/PR links. Do not claim production fixed from local tests. Finish authorized outcome and required verification, then reconcile Tasks/Steps, finalize via runs_complete(finalizingExecutionId), complete root and stop presence. An assistant turn or PR is not completion.`,
  },
  {
    slug: 'projects-planning',
    name: 'Planning and software understanding',
    workIntents: ['planning', 'investigation'],
    summary:
      'Preserve full requirements and acceptance criteria in versioned Plans. Reuse records through bounded discovery. Milestones group Issues toward observable outcomes; Goals organize substantial hierarchy. Stages and headings are not Milestones. Planning uses Issue plus Plan/Capture without artificial implementation Runs. Check capabilities before Software Entities and reconcile only evidenced concepts.',
    body: `# Planning and software understanding\nAn explicit planning or approved investigation request authorizes Issue plus Plan/Capture recording; ordinary speculation creates no work records. Planning never implies implementation. Save the full supplied specification with immutable revisions, source and linked documents. A summary or reference to an unavailable conversation is not the specification. Large source material may be split into linked versioned documents while the canonical Plan indexes every part and authority order.\n\nUse Milestones for shared observable results across Issues, not headings, waves, agent assignments or arbitrary time boxes. Goals organize substantial outcome hierarchy; Cycles represent real scheduled time boxes. Reuse existing work and split independently verifiable changes. Read canonical vocabulary rather than duplicating definitions. Revise the same logical Plan when intent changes; superseded means another logical Plan replaced it. Never fabricate historical plans to satisfy completion.\n\nCall planning_capabilities_get before rich artifacts or Software Entities. Search before creating durable application concepts. Use multiple reliable evidence sources; a folder is not an architectural boundary. Do not create an Entity for every file, class or task. Enrich stubs only from relevant work, keep uncertainty explicit and reconcile touched concepts/relations/bindings only. Planning visibility gaps require disclosure and recovery; never manufacture a Run solely for visibility.`,
  },
  {
    slug: 'projects-review-verification',
    name: 'Review and verification evidence',
    workIntents: ['review', 'verification'],
    summary:
      'Record findings and actual verification evidence. Reviews use Issue/Plan linkage without artificial implementation Runs. Authorized fixes use real Runs. Set implementing Runs to verifying when checks begin, keep exact execution Live during checks, and distinguish local results, required release gates and deployed behavior. A full task count alone proves no acceptance.',
    body: `# Review and verification\nRead the current Plan and scope, inspect actual changes, and record findings with actionable evidence. Read-only reviews do not manufacture implementation Runs for visibility. If linkage cannot support a review execution, preserve the exact integration gap. Authorized fixes use a real same-scope Run.\n\nWhen checks start, set the implementation Run to verifying, update its verification Step and Tasks, and record pending checks. Read and act on every check result; never report a pass you did not observe. The runtime adapter observes work through long checks without model lease calls. Distinguish branch regressions, known baseline failures, checks still pending and release requirements. A passing local projection test does not prove the deployed UI fixed.\n\nRecord structured Verification and an execution Report including changed scope, findings, decisions, check commands/results, documentation impact and remaining gates. Task totals do not replace acceptance evidence. Reconcile Tasks/Steps before handoff, finish children before root finalization, and leave precise waiting conditions without artificially maintaining idle presence.`,
  },
  {
    slug: 'projects-orchestration',
    name: 'Orchestration and integration',
    executionPatterns: ['orchestrated', 'parallel', 'mixed'],
    summary:
      'Register the root before dispatch. Create a bounded Brief and genuine child lineage; workers bind their own sessions, identity and runtime observers. Use scoped delegated credentials, never root secrets. Workers report their evidence; roots govern shared integration. Capability denials are final. Integrate, verify and finish children before finalizing Run/root.',
    body: `# Orchestration\nHonor user model, topology and delegation preferences. Register root and preserve the current Plan before dispatch. Runtime adapters own presence. Each worker needs a Projects Brief, supported delegation lineage and its own actual native identity/runtime observer. Queued dispatch may exist before startup; never invent a running worker or reuse parent session identity.\n\nEvery Brief and launch includes the read-first .agents/rules/876-projects-mcp.md reference (or portable canonical URL), Project, Issue, Run, Brief, assigned Step and genuine parent execution IDs. Include objective, acceptance, bounded scope, allowed/forbidden paths, exact sources/Plan revision/dependencies, requested harness/model, runtime identity reporting, scoped capabilities, further-delegation authorization, output/report destinations, verification, development links, startup and completion duties. Workers fetch execution_context and brief_context and verify their own MCP access.\n\nCross-harness workers receive fresh short-lived scoped credentials, never root/operator secrets. Nested delegation requires explicit authorization and server-supported subsets/depth. Capability denials are final, not invitations to bypass. Workers report execution-scoped progress/evidence/Delivery directly; roots govern Issues, Runs, Milestones, assignment and acceptance. A worker Report never completes the root Run. Keep root Live through integration, independently verify output, reconcile evidence and links, finish children, finalize Run, finish root and stop adapter.`,
  },
  {
    slug: 'projects-worker',
    name: 'Bounded worker participation',
    roles: ['worker'],
    summary:
      'Fetch execution_context and brief_context. Read full assigned Brief and rules, bind actual session/runtime identity. Work only within grant and scope; report own progress, evidence and final Report directly. Do not govern shared Issue/Run lifecycle or bypass denied capabilities. Finish only your own Execution.',
    body: `# Worker duties\nRead the full Brief and canonical Projects guide before work. Fetch execution_context and brief_context; validate exact Project/Issue/Run/Brief/Step/parent identifiers. Confirm your own MCP access, bind actual native session/model/reasoning. Parent access and runtime identity are not inherited. Missing native todo tools require disclosed Projects Tasks fallback.\n\nRespect allowed paths, forbidden paths, acceptance criteria and scoped capabilities. Never use the parent's platform secret or native session. No nested delegation without explicit authorization and server-supported subset grants. Capability denials are final. Preserve findings and recovery facts when tooling fails while continuing only authorized work.\n\nReport your own progress, blockers, verification, Delivery and result directly in Projects. Propose follow-ups to root rather than changing shared Issue/Run/Milestone state. Submit a concise final Report with changed files, decisions, checks, documentation impact and unresolved gaps. Complete only your own execution; root integrates and accepts, governs shared lifecycle and completes the Run. Silence does not imply completion or failure.`,
  },
  {
    slug: 'projects-resume-recovery',
    name: 'Resume, takeover and non-blocking recovery',
    recoveryOnly: true,
    summary:
      'Restore existing Plan, Tasks and Steps. Reuse eligible Execution only for the same native identity; create a truthful successor for a new runtime without mutating predecessor or inventing delegation. The runtime adapter owns fresh observation across recovery; do not create lease traffic. Disclose failures, preserve pending facts, actively repair through trusted tooling and retry once per concrete repair; never fabricate history.',
    body: `# Resume and recovery\nRead canonical execution context, current Plan, Tasks, Steps, development links and unresolved tracking gaps. Preserve completed work and pending checks. Same actual native session, harness/model/reasoning means resume: reuse eligible nonterminal Execution. New session or immutable runtime identity means continuation/takeover: bind your real session and create a successor under the valid existing Run. Never reopen completed Runs or replace executions just to reset Live. A new root has no parent unless genuine delegation occurred. Reconcile abandonment only from evidence.\n\nAt recovery boundaries restore the actual native session and owning host. The runtime adapter owns fresh observation. Do not poll leases or create competing adapters. For a deterministic degraded warning, make one bounded trusted repair, preserve the gap and continue authorized work.\n\nOn tracking/write/discovery/adapter failure disclose the exact failed operation and reason immediately. Record known IDs, source refs, identity, timestamps, scope, pending writes, checks and links in gitignored .876/pending-tracking. Actively diagnose with 876 mcp discover/doctor/sync/ensure; never hand-edit harness configs. Retry once per concrete repair and reconcile at the next meaningful boundary and handoff. Preserve unresolved gaps in trackingHealth/Reports. Recovery notes do not satisfy missing tracking. Do not keep idle execution alive for bookkeeping, fabricate historical leases or bypass authorization.`,
  },
  {
    slug: 'projects-development-links',
    name: 'Development evidence and reconciliation',
    enforcement: 'recommended',
    summary:
      'Record branch, commit, PR and deployment evidence through Projects development links. Keep internal Projects identifiers out of PR metadata and branch names. Use Closes/Fixes/Refs #N only for a verified real repository GitHub Issue; omit the related issue section otherwise. PR creation, merge and production verification are distinct results; a link never proves Run completion.',
    body: `# Development links\nRecord known repository/branch/commit/PR/deployment links through issue_development_link and read issue_development_links. Preserve exact provider IDs, URLs, scope and evidence. Internal Projects identifiers stay out of PR titles, bodies, Related Issues, closing syntax and branch names. Never derive a GitHub Issue number from a Projects key. Before using Closes/Fixes/Refs #N, verify a real Issue in this repository; omit the Related GitHub Issue section when none exists. Projects development links preserve the private association. GitHub Issues are selective durable repository-facing work, not a substitute for Projects Plans/Briefs/Reports. Use Fixes only for full resolution and Refs for partial changes. Never publish sensitive content or credentials.\n\nReconcile touched software and documentation evidence through supported tools. Related-work reconciliation is bounded to at most ten plausible candidates with two bounded reads and verified evidence, not workspace scans. Capture precise pending merge/release/production gates. PR creation or update never automatically completes a Run; a merged change is not evidence of successful rollout. If PR ready is the agreed outcome, record that result and outstanding gates in the Report before truthful completion. Otherwise continue required checks/review/release or record the precise wait and stop native renewal while idle. MCP reminders apply to Issue reads and GitHub work after context loss: restore assignment IDs, Tasks and actual native runtime identity; successful server writes show only Recent activity. Keep each independently verifiable gate represented truthfully in Tasks/Steps. Server reconciliation behavior must be documented only after it actually exists; preserve local fallback gaps without pretending durable retries have run.`,
  },
  {
    slug: 'projects/tracking-only',
    name: 'Tracking-only intake',
    enforcement: 'optional',
    workIntents: ['planning', 'investigation'],
    summary:
      'Record-only tracking creates no Run, implementation Execution, Live work session, Tasks, or generic Wiki. Save structure, then stop.',
    body: `# Tracking-only intake\nWhen the user says set up, upload, track, save for later or don't start: read the plan for its outcome and independent deliverables; reuse existing Milestones and Issues; create a Milestone only if the work-structure tests pass; create Issues with plain titles, type, short context and acceptance criteria; link dependencies; save each Issue Plan with issue_plan_upsert; do not create generic Wiki pages; stop with no Run, implementation Execution, Live work session, Tasks, verification claiming work started, or native implementation todos; return the structure and ask which Issue to start unless the user already named it.`,
  },
  {
    slug: 'projects/work-structure',
    name: 'Milestone and Issue structure',
    enforcement: 'optional',
    workIntents: ['planning', 'implementation', 'investigation'],
    summary:
      'Milestones are observable multi-Issue outcomes. Issues are independently understandable and verifiable changes. Titles pass the result and outside-reader tests.',
    body: `# Work structure\nMilestone: use when two or more Issues together deliver one recognizable outcome whose exit criteria can be stated clearly. Do not use for one bug, one feature, one PR, one assignment, plan heading, phase or verification stage. Issue: split when results can ship, verify, defer or block independently or carry separate risk. Do not split by file, layer, agent or heading. Titles: use the result test and outside-reader test. Bug titles may state the symptom. Avoid internal jargon and bundles. Keep exact user-provided titles. Type: Bug for broken behavior, Feature for new capability, Task for internal work. Description: context plus acceptance. Put procedure in the Plan.`,
  },
  {
    slug: 'projects/tasks',
    name: 'Semantic task lists',
    enforcement: 'optional',
    workIntents: ['implementation'],
    summary:
      'Tasks are user work, meaningful checks and integration — never Projects, MCP, Live or sync chores. Write imperative content plus a present-continuous activeForm.',
    body: `# Semantic tasks\nA Task is an action, object and result. Write imperative content plus a present-continuous activeForm; Live uses activeForm. Title every task in natural human language naming the concrete action or result, with no phase, stage, or step labels in the title. Use a list for three or more meaningful steps. Trivial one-step work needs one Task or none; questions need none. Aim for roughly 3–8; warn past ~12. Keep one in progress for sequential work. Rewording keeps identity. Review fixes update or append. Never Tasks: creating/registering Projects records, Live/lease/observer checks, MCP checks, sync/reconcile/readback, reading the guide, confirming handoff metadata, waiting for CI, permission requests, answering a question or writing an ad hoc file. Blocked reasons live in status metadata, not titles.`,
  },
  {
    slug: 'projects/pr-lifecycle',
    name: 'PR lifecycle on one Run',
    enforcement: 'optional',
    workIntents: ['implementation', 'review', 'verification'],
    summary:
      'PR work stays on the same Issue and Run. Review findings map to existing or new Tasks. Merge only when authorized.',
    body: `# PR lifecycle\nPR work stays on the same Issue and Run. Opening/updating PRs, CI, merge and review are Steps/GitHub events, not separate Issues by default. When review findings arrive: record fix authorization; create Apply review findings (kind fix); map each finding to an existing Task, new Task or independently scoped linked Issue; record the mapping once; verify; update the PR. Do not add Watch CI as a standing Task. A failing check may create a specific fix Task. Merge only when authorized. Complete the Run after successful integration and required evidence.`,
  },
  ...['codex', 'muse', 'opencode'].map((harness) => ({
    slug: `projects-harness-${harness}`,
    name: `${harness} integration`,
    kind: 'harness-guide',
    harnesses: [harness],
    summary:
      harness === 'opencode'
        ? 'OpenCode exposes todo.updated with stable sessionID, id, content and status for an opt-in Task bridge. Interactive Live capability requires a verified native plugin/session lifecycle; process wrappers around unrelated commands prove nothing. Do not label OpenCode fully Live-capable without active/idle/resume evidence.'
        : `${harness} supports native session observation. Bind its actual native session log and owning host. Presence is observed out of band without model lease calls. Task synchronization remains MCP-driven; do not assume a private native todo table. Use trusted MCP registration and report activation/restart requirements from actual readiness.`,
    body: `# ${harness} integration\nUniversal lifecycle remains in workflow guidance. Select this guide from trusted Execution.harnessKey, not model prose. ${harness === 'opencode' ? 'The todo.updated plugin event exposes sessionID and stable todo id/content/status, supporting an opt-in task bridge. Native interactive presence requires real session/plugin active, idle and resume observation. Do not substitute arbitrary child process wrappers or claim full Live support before acceptance.' : 'The supported native observer reads lifecycle metadata from the actual session and owning host. It does not provide a trusted native todo row contract; synchronize Tasks through MCP. Never read private reasoning or prompts to infer runtime identity.'}\n\nUse 876 mcp discover/doctor and trusted sync/ensure for configuration. Verify activation against the actual installed harness; configuration alone does not prove access. New-session/reload requirements must be reported from real adapter readiness. A missing UI is not evidence no adapter exists. Temporary known issues require linked evidence and reviewBy expiry; do not publish unsupported claims for other harnesses.`,
  })),
]

export const systemGuidanceSeed = guides.map((guide) => ({
  artifact: guidanceArtifactInputSchema.parse({
    slug: guide.slug,
    name: guide.name,
    description: guide.summary,
    kind: 'kind' in guide ? guide.kind : 'guide',
    protected: guide.slug === 'projects-core',
  }),
  revision: guidanceRevisionInputSchema.parse({
    bodyMarkdown: guide.body,
    card: { summary: guide.summary, rules: [] },
    enforcement: 'enforcement' in guide ? guide.enforcement : 'mandatory',
    applicability: guidanceApplicabilitySchema.parse({
      workIntents: 'workIntents' in guide ? guide.workIntents : [],
      roles: 'roles' in guide ? guide.roles : [],
      executionPatterns:
        'executionPatterns' in guide ? guide.executionPatterns : [],
      harnesses: 'harnesses' in guide ? guide.harnesses : [],
      recoveryOnly: 'recoveryOnly' in guide ? guide.recoveryOnly : false,
    }),
    changeSummary:
      'Editorial migration of the canonical Projects operating contract',
  }),
}))
