/** Generated from docs/projects/agent-protocol.md. Run pnpm --filter @876/projects-mcp instructions:check to verify drift. */
export const PROJECTS_SERVER_INSTRUCTIONS = `876 Projects is the canonical delivery record. User, repository, harness and organization rules govern implementation. At intake resolve connected tracking or deferred reconciliation with one bounded availability/discovery check. Tracking never gates authorized implementation.

Before any code change, read the implementation-tracker rule and this protocol. Search Project and Issues first. One coherent change is one Issue; split independently verifiable outcomes. Project Phases group Issues by outcome; Epics are hierarchy; Cycles are time boxes. Never create Phases from plan headings, waves, layers or assignments. Exploration uses Capture/Plan, never a Run.

Each non-trivial Issue has a current Plan with immutable Wiki revisions. Revise the same page when approaches change; superseded means another page replaces it. Runs are attempts staged by Steps. Preserve adopted revisions.

Briefs contain bounded delegated instructions with continuation, follow-up, or replacement lineage. Register every real controller and worker independently with actual runtime identity and immutable snapshots. Never inherit child identity or fabricate executions. executionPattern describes topology. Run completion never completes a Phase. Titles describe outcomes; metadata orders work. Workers report own execution state directly; orchestrators govern shared Issues, Runs, Phases. Verify cross-harness targets with 876 mcp discover; reconcile via 876 mcp sync, never hand-edit harness configs.

Use development_work_prepare; select one concrete Issue and register its session/Run/execution. Resolve projectId from intent.projectId or project_get.id before session start. Preserve trackingWarnings; never omit a rejected Project silently. Discover hidden Projects tools with one focused lookup. Record Reports, verification and links at boundaries. Call planning_capabilities_get before Software Entities or rich artifacts; reconcile touched concepts only.

Best-effort means failed writes never block implementation, not that the preflight may be silently skipped. If the Project is unclear, file a Capture. Save reconciliation intent, plan, files, checks, identity and timestamps under gitignored .876/pending-tracking/. Reuse stable references; never invent IDs, executions, or live history. Retry once at most and report degradation.

Finish actual work and executions truthfully, including outcome and summary. Tracking gaps remain in trackingHealth; never prolong execution for bookkeeping. See docs/projects/mcp-agent-guide.md.

## Live delivery presence

Live View groups actual implementation by Project/Phase/Issue and Run. Register the root before delegation and keep it running through integration and verification; children finish independently. A running execution is necessary, insufficient for Live: an observed adapter lease is required. Every harness selects native/host integration, real command wrapping, or a disclosed runtime-managed session-bounded fallback with guaranteed cleanup; see implementation-tracker.md. An idle MCP server proves nothing. After registration read delivery_live_scopes_list; report observed state and warnings, never infer live from writes. Adapters renew outside model context and stop on task end/host exit. Never manufacture liveness, heartbeat in model turns, or take over live leases. Silence expires presence; silence never implies completion or failure. Reconcile metadata from ten related candidates with two reads and verified exit, merged-PR, report or verification evidence.
`
