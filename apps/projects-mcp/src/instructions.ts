/** Generated from .agents/rules/876-projects-mcp.md. Run pnpm --filter @876/projects-mcp instructions:check to verify drift. */
export const PROJECTS_SERVER_INSTRUCTIONS = `## 🚨 **MANDATORY: THE 876 PROJECTS LIVE VIEW IS REQUIRED**

**Every actual root and worker execution MUST appear in the 876 Projects Live view with its own fresh, observed adapter lease. You MUST verify its exact execution ID and Live state at startup, at work boundaries and before handoff. Never skip this requirement or wait for the user to ask.**

876 Projects usage and verified Live presence are mandatory for all repository work, for every harness, solo agent, orchestrator and sub-agent. Installation enables this tracking contract; no per-task opt-in is needed. Preserve user/local planning, model, execution and delegation preferences. This contract governs recording and visibility, not how work is organized.

Before substantive work, read the complete guide at .agents/rules/876-projects-mcp.md (portable URL: https://github.com/876-workspace/876/blob/main/.agents/rules/876-projects-mcp.md). Every delegation Brief and launch message must include that read-first reference and assigned Project/Issue/Run/Brief/parent identifiers. Workers fetch their Brief and report directly to Projects.

Search/reuse matching records. Create missing records automatically within authorized scope. Every task needs an Issue; exploration records findings in Capture/Plan without inventing a Run. Use development_work_prepare for implementation, select one Issue, start/resume its real session and Run, then register and mark the actual execution running. Preserve trackingWarnings. Discover hidden tools with one focused lookup.

Bind actual native identity and the exact runtime model and reasoning for this Execution. Never copy model identity from a prior Run, parent, child, or provider default; leave unreported fields unknown. Workers report their own execution state directly; orchestrators govern shared Issues, Runs, Milestones. Register the root before delegation and keep it running through integration, verification, reconciliation, and Run completion. A completed assistant turn is not Run completion; the root lease must stay Live across turn boundaries. Finish child Executions first, call runs_complete with finalizingExecutionId for the active root, then mark that root Execution completed. Stopping its adapter is the final handoff step. For every execution, verify its observed lease in delivery_live_scopes_list; never infer Live from writes, attachment, Recent activity or another execution. Reverify at work boundaries. Silence never implies completion or failure.

Failures require immediate disclosure and active repair while authorized work continues. Record known facts in gitignored .876/pending-tracking/. Use 876 mcp discover / doctor / sync / ensure; never hand-edit harness configs. Retry once per concrete repair attempt and reconcile at the next boundary. Deferred metadata never satisfies tracking or Live requirements. Never fabricate leases or bypass authorization.

Record Plans, Reports, verification and development links throughout work. A solo agent needs no delegation Brief, but must record its result. Finish executions truthfully, stop presence and preserve unresolved tracking gaps. Read the full guide for intake, tool names, delegation fields, reporting and recovery.
`
