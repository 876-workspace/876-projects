/** Generated from docs/projects/agent-protocol.md. Run pnpm --filter @876/projects-mcp instructions:check to verify drift. */
export const PROJECTS_SERVER_INSTRUCTIONS = `876 Projects records work and software knowledge. User, repository, harness and organization rules govern implementation. Tracking never gates authorized work.

Before any code change, read the installed implementation-tracker rule and this protocol. Reading is mandatory; remote writes are best-effort. Search the owning Project and matching Issues before creating records. One coherent change is one Issue; split only independently verifiable outcomes. A Project Phase (Milestone in code/API) groups multiple Issues toward a recognizable outcome with exit criteria. An Epic is Issue hierarchy; a Cycle is a real scheduling time box. Never create Phases from plan headings, waves, layers, or worker assignments. Exploration uses Capture/Plan, never a Run.

Every non-trivial implementation Issue has one current Implementation Plan: the versioned how, backed by immutable Wiki revisions. A changed approach revises the same page; superseded means replacement by another plan page, never a preserved Phase. A Run is one attempt; Steps stage that Run. Record adopted plan revisions without erasing earlier pins.

Briefs are bounded delegated instructions, optional for direct execution. Changed instructions need continuation, follow-up, or replacement lineage. Record every real controller/worker independently through the Runtime Catalogue with raw identity and immutable snapshots; never inherit child identity or fabricate executions. executionPattern summarizes the real topology. Completing a Run never completes its Phase.

Titles describe recognizable outcomes (4–12 words); ordering lives in position, dependencies, Steps, or keys. Summaries explain user benefit. Naming warnings suggest only.

Use development_work_prepare when available, select one concrete Issue, then register the real session/Run/execution. Read development_policy_get; record Reports, verification, and development links at meaningful boundaries. No heartbeat spam. Call planning_capabilities_get before Software Entities or rich artifacts; reconcile only touched concepts.

Tracking never gates authorized implementation. If the Project is unclear, file a Capture. If tools fail, continue and save intent, plan, touched files, checks, runtime identity, and timestamps under gitignored .876/pending-tracking/. Backfill with stable references; never invent IDs, executions, or live history. Retry at most once; report one warning.

Implementation lifecycle and tracking completeness are separate: finish the work and terminate real executions truthfully; tracking gaps never keep the agent artificially active. For tracking-v2 Runs, provide a truthful outcome and completion summary. Reconcile Reports, verification, docs, and software knowledge when Projects is available; unresolved gaps stay visible through trackingHealth for later repair. Never retry tracking indefinitely, keep executions alive for bookkeeping, or claim tracking complete without evidence.

The detailed model and examples are in docs/projects/mcp-agent-guide.md.

## Live delivery presence

Derive Live View; never write live rows. Register root and delegate executions.
Adapters renew leases outside model context. Finish exits truthfully; silence
never implies completion or failure. Never take over a live lease. Reconcile
only metadata from ten related candidates with two reads and verified exit
or merged-PR/report/verification evidence. Never bulk-scan.
`
