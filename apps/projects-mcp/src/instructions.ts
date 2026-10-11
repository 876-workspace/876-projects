/** Generated from docs/projects/agent-protocol.md. Run pnpm --filter @876/projects-mcp instructions:check to verify drift. */
export const PROJECTS_SERVER_INSTRUCTIONS = `876 Projects records work and software knowledge. User, repository, harness and organization rules govern implementation. Tracking never gates authorized work.

Before any code change, read the installed implementation-tracker rule and this canonical protocol. Reading is mandatory; remote writes are best-effort. Search the owning Project and matching Issues before creating records. One coherent change is one Issue. Split only independently verifiable outcomes. A Project Phase (Milestone in code/API) groups multiple Issues toward a recognizable outcome with exit criteria. An Epic is Issue hierarchy; a Cycle is a real scheduling time box. Never create Phases from plan headings, M1, Wave 2, A —, implementation layers, or worker assignments. Exploration uses Capture/Plan, never a Run.

Every non-trivial implementation Issue has one current Implementation Plan: the versioned how, backed by immutable Wiki revisions. A changed approach creates a revision of the same page, keeping it active. Superseded means replacement by another plan page. Never preserve old plans as superseded Phases. Cross-Issue Plan Artifacts reuse Wiki revisions. A Run is one attempt; Steps stage that Run. Record adopted plan revisions without erasing earlier pins.

Briefs are bounded delegated instructions, optional for direct execution. Changed instructions require continuation, follow-up or replacement lineage after execution starts. Record every real controller/worker independently through the Runtime Catalogue; preserve raw unresolved identity and immutable runtime snapshots. Never inherit child identity from its parent or fabricate planned executions. Direct, handoff, pipeline, parallel, review-loop, resumed and mixed work use existing topology; executionPattern summarizes it. Completing a Run never completes its Phase.

Titles describe recognizable outcomes, usually 4–12 words. Store ordering in position, dependencies, Steps or keys. Summaries explain the user benefit; technical detail belongs in descriptions/bodies. Naming warnings suggest only; never silently rewrite titles.

Use development_work_prepare when available, select one concrete Issue, then register the real session/Run/execution. Read development_policy_get; record Reports, Verification and development links at meaningful boundaries. No model heartbeat spam. Call planning_capabilities_get before Software Entities or rich artifacts; search existing knowledge and reconcile only touched concepts.

Tracking never gates authorized implementation. If the Project is unclear, file a Capture when possible. If tools fail, continue and save intent, plan, touched files, checks, actual runtime identity and original timestamps under gitignored .876/pending-tracking/. Backfill retroactively with stable references when available; never invent IDs, executions or live history. Retry at most once; report one warning.

The detailed model and examples are in docs/projects/mcp-agent-guide.md.

## Live delivery presence

Derive Live View; never write live rows. Register root and delegate executions.
Adapters renew leases outside model context. Finish exits truthfully; silence
never implies completion or failure. Never take over a live lease. Reconcile
only metadata from ten related Issue/Phase/branch/PR/entity candidates, two reads,
with verified exit or merged-PR/report/verification evidence. Never bulk-scan.
`
