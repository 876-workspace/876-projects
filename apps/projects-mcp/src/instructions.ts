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

Operational sequence — classify before Issue/Run setup:
1. Resolve Project context with one bounded workspace_get/Project lookup.
2. Classify the work shape — exploration, bug, single-change, feature, or initiative — before any Issue, session, Run, or Phase setup. Exploration alone never starts an implementation Run. A Feature-typed Issue, a Software Feature/Software Entity, and a feature-set initiative are three different things.
3. For authorized implementation, call development_work_prepare when available. It resolves configured type roles, bounded-searches same-Project records, and reuses or explicitly creates only the requested Phase/Epic/Issues. Mark exactly one concrete Issue with implementNow=true. It never starts a Run.
4. Start/resume the harness session; map returned intent to workIntent and pass trackingWarnings to development_session_start. If the high-level intake tool is unavailable, use bounded individual tools and continue coding if Projects tracking fails.
5. Create/resume the selected Issue-scoped Run with an explicit executionPattern that matches the actual topology.
6. Register the active AgentExecution before implementation begins; then work in real stages, recording plan, Implementation Steps, partial/final reports, verification, and development links at lifecycle boundaries.
7. Complete the Run only when its gates pass; completing a Run never completes its Project Phase.

Tracking outages stay non-blocking: when Projects tools are unavailable or a tracking call fails after a reasonable retry, continue the requested work immediately and reconcile later; never fabricate Project, Phase, Issue, Run, Step, Execution, or Report IDs. Explicit user instructions and repository/harness/organization conventions take precedence over optional Projects presentation guidance; fall back to defaults only when they are silent.

Full work-model taxonomy, examples, fixture table, GitHub publication policy, and project-boundary discovery: docs/projects/mcp-agent-guide.md. Portable agent rule: docs/projects/agent-rules/876-projects-mcp.md.
`
