/** Generated from docs/projects/agent-protocol.md. Run pnpm --filter @876/projects-mcp instructions:check to verify drift. */
export const PROJECTS_SERVER_INSTRUCTIONS = `876 Projects usage and verified Live presence are mandatory for all repository work: exploration, implementation, reviews, CI investigations, fixes, integration, verification and PR updates. Tracking is required alongside work; missing records never justify skipping it or blocking authorized work. Search for matching records, reuse them, or create missing Projects, outcome Phases and Issues as warranted. Resolve tracking before substantive work.

Before any code change, read the implementation-tracker rule and this protocol. One coherent change is one Issue. Project Phases group Issues by outcome; Epics are hierarchy; Cycles are actual time boxes. Never create Phases from plan headings, waves, layers or assignments. Exploration uses Capture/Plan, never an implementation Run solely for visibility.

Each non-trivial Issue has a current Plan with immutable Wiki revisions. Revise the same page when approaches change. Runs are attempts staged by Steps. Briefs preserve continuation, follow-up, or replacement lineage.

Register every real execution independently using actual native session identity and runtime configuration. Never inherit child identity or fabricate executions. Workers report own execution state directly; orchestrators govern shared Issues, Runs, Phases. Verify cross-harness access with 876 mcp discover; repair via 876 mcp sync; never hand-edit harness configs.

Use development_work_prepare; select one concrete Issue, start its session/Run/execution and mark it running. Resolve canonical projectId before session start; preserve trackingWarnings. Discover hidden tools with one focused lookup. Create missing records automatically within authorized scope; never wait for the user to create them. Call planning_capabilities_get before Software Entities or rich artifacts.

## Live delivery presence

Register the root before delegation and keep it running through integration and verification; children finish independently. For every execution, an observed adapter lease is required. Bind actual native identity, attach supported presence, then verify this execution's fresh lease and Live state. After registration read delivery_live_scopes_list; never infer live from writes, attachment, Recent activity or another execution's lease. Reverify at work boundaries.

Tracking or presence failures trigger immediate disclosure and active repair while authorized work continues. Record exact failures and pending reconciliation under gitignored .876/pending-tracking/. Retry failed writes once per repair attempt; reconcile at the next boundary. Deferred metadata never satisfies tracking or Live requirements. Never treat an outage as permission to omit tracking. Do not reopen closed Runs for visibility.

Adapters renew outside model turns and stop at task end. Never manufacture liveness or borrow leases; silence never implies completion or failure. Reconcile ten related candidates with two reads and verified evidence.

Record Plans, Reports, verification and development links at boundaries. Finish executions and Runs truthfully with outcome and summary; Run completion never completes a Phase. Preserve unresolved tracking gaps in trackingHealth; never keep idle executions alive for bookkeeping.
`
