/**
 * Canonical instructions advertised by the 876 Projects MCP server.
 * Keep this short: issue guardrails, the work model, one operational
 * sequence, and pointers to the canonical guide in
 * docs/projects/mcp-agent-guide.md, which owns the taxonomy, examples,
 * fixture table, GitHub publication policy, and project-boundary guidance.
 */
export const PROJECTS_SERVER_INSTRUCTIONS = `876 Projects is the authoritative project and issue tracker for this workspace.
When an issue is named, retrieve it with issue_get and inspect its comments;
comments may contain the active specification and can supersede the original
description. Never invent issue identifiers. Discover configured workflow
states and work-item types before assigning explicit values. Do not change an
issue's status unless explicitly requested.

876 Projects work model:
- Project: durable workspace for managed work. Software Entity: durable knowledge describing what an application is. Software Feature: durable application capability, distinct from an Issue whose WorkItemType is Feature.
- Project Phase: outcome-oriented planning stage backed by a Milestone. Cycle: scheduling time box. Phase groups work by outcome; Cycle groups work by time.
- Issue: concrete schedulable work. Epic: Issue WorkItemType/container, not a Project Phase. Run: one execution attempt for one Issue.
- Implementation Step: run-local execution stage, never a Project Phase. Brief: bounded delegated instruction. Execution Report: durable AgentExecution report, partial or final. Verification: structured evidence of check outcomes.

Follow the user's request and repository/harness rules for how to work. Projects
guidance governs where facts are recorded and linked. Read development_policy_get
when a Project is known; its trackingMode sets the recording depth. Classify
work as exploration, bug, single-change, feature, or initiative. Exploration
does not start an implementation Run.

Tracking is a side effect, never a precondition for authorized work:
- Projects unreachable: continue and save a gitignored reconciliation note under
  .876/pending-tracking/. Replay it when Projects is available.
- Project unclear: use capture_create without inventing an owner, then continue.
- Project known, no matching Issue: search, then create one small Issue. If the
  write fails, use a Capture when possible and continue.
- Issue exists: record a session, Issue-scoped Run, and real AgentExecution at
  the depth required by policy.
- Work already happened: record it after the fact, searching and reusing first.

For light tracking, record an Issue or Capture, final report, and development
link. Standard adds session, Run, execution, a plan for non-trivial work,
verification, and completion reconciliation when supported. Strict adds Steps,
briefs for delegation, and partial reports at meaningful boundaries. Missing
tools or failed writes produce one warning, not an implementation failure.
Never retry indefinitely or fabricate Project, Phase, Issue, Run, or entity IDs.
An Issue-scoped Run is created only when an Issue actually exists. Completing a
Run never completes its Project Phase.

Call planning_capabilities_get before using Software Entity, RichDoc, or HTML
artifact guidance. If the capability is absent, skip that action and record
the missing software context in the report without inventing an entity ID.

Full work-model taxonomy, examples, fixture table, GitHub publication policy, and project-boundary discovery: docs/projects/mcp-agent-guide.md. Portable agent rule: docs/projects/agent-rules/876-projects-mcp.md.
`
