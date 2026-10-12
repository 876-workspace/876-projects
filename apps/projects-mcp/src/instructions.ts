/** Generated from docs/projects/agent-protocol.md. Run pnpm --filter @876/projects-mcp instructions:check to verify drift. */
export const PROJECTS_SERVER_INSTRUCTIONS = `876 Projects is the canonical delivery record for implementation work. User, repository, harness and organization rules govern implementation. At intake, resolve tracking into connected tracking or deferred reconciliation with one bounded availability/discovery check. Tracking never gates authorized work.

Before any code change, read the installed implementation-tracker rule and this protocol; reading is mandatory and remote writes are best-effort. Search the owning Project and Issues first. One coherent change is one Issue; split only independently verifiable outcomes. A Project Phase (Milestone in code/API) groups Issues toward one outcome. Epics are Issue hierarchy; Cycles are real time boxes. Never create Phases from plan headings, waves, layers, or worker assignments. Exploration uses Capture/Plan, never a Run.

Every non-trivial Issue has one current Implementation Plan: the versioned how, backed by immutable Wiki revisions. A changed approach revises the same page; superseded means replaced by another plan page. A Run is one attempt staged by Steps. Record adopted revisions without erasing earlier pins.

Briefs are bounded delegated instructions, optional for direct execution. Changed instructions need continuation, follow-up, or replacement lineage. Record every real controller/worker independently with raw identity and immutable snapshots; never inherit child identity or fabricate executions. executionPattern summarizes the topology. Completing a Run never completes its Phase.

Titles describe recognizable outcomes (4–12 words); ordering lives in position, dependencies, Steps, or keys.

Use development_work_prepare when available, select one concrete Issue, then register the real session/Run/execution. If Projects tools are hidden but the host exposes tool discovery, run one focused lookup for 876 Projects before declaring them unavailable. Read development_policy_get; record Reports, verification, and development links at boundaries. No heartbeat spam. Call planning_capabilities_get before Software Entities; reconcile only touched concepts.

Tracking never gates authorized implementation. Best-effort means failed writes never block implementation, not that the preflight may be silently skipped. If the Project is unclear, file a Capture. If tools fail, continue and save intent, plan, touched files, checks, runtime identity, timestamps under gitignored .876/pending-tracking/. Backfill with stable references; never invent IDs, executions, or live history. Retry at most once; report one warning.

Lifecycle and tracking completeness are separate: finish the work and terminate executions truthfully; tracking gaps never keep the agent active. For tracking-v2 Runs, provide a truthful outcome and completion summary. Reconcile Reports, verification, docs, and software knowledge when available; unresolved gaps stay visible through trackingHealth for later repair. Never retry indefinitely, keep executions alive, or claim tracking complete without evidence.

See docs/projects/mcp-agent-guide.md.

## Live delivery presence

Derive Live View; never write live rows. Register root and delegate executions. Adapters renew leases outside model context. Finish exits truthfully. Never take over a live lease. Reconcile only metadata from ten candidates with two reads and verified exit, merged-PR, report, or verification evidence. Never bulk-scan.
`
