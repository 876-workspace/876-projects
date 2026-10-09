/**
 * Canonical instructions advertised by the 876 Projects MCP server.
 * Sourced from the behavioral guidelines in docs/projects/mcp-agent-guide.md.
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

Development execution protocol:
- Every code/config/test/rule change resolves to one coherent Projects Issue. Search first and reuse same-scope work; otherwise create a small Issue before the first implementation edit.
- Before the first edit: resolve the Issue and its Project Phase membership when applicable; start/resume the harness session; create/resume the Issue-scoped Run with explicit executionPattern; persist the Issue plan; create real Implementation Steps; register the active AgentExecution; and link the working branch when it exists.
- executionPattern is required for every new agent-created Run: direct (one implementer), orchestrated (orchestrator delegates children), parallel (peer workers), continued (genuine continuation), or mixed (combined/changed topology). Choose the actual topology; do not equate harness with topology. Keep nullable legacy Runs compatible.
- Record the actual harness independently from model and topology. Cursor is a harness (not a model provider) and can run direct work or join orchestration/parallel work.
- Direct work registers role=implementer and no fake orchestrator. Orchestration registers the orchestrator before dispatch and child executions before dispatch with parent, current Step, and Brief lineage. Parallel work registers peer executions.
- Show Implementation Step X/Y only when multiple real ImplementationSteps exist. Update Steps at their boundaries only; never call a run-local step a Project Phase.
- Live now is based on fresh execution/session evidence. A nonterminal Run alone is never proof an agent is executing. Do not request routine model heartbeats; meaningful development writes refresh presence, and harness adapters may touch outside the LLM turn. Stale presence expires without rewriting Run/Execution history.
- At meaningful lifecycle boundaries, update Projects as work happens. For long/weaker-model Runs, each Implementation Step boundary records Step-specific verification, a concise partial AgentExecution report (completed scope, areas, decisions, verification, gaps, next Step), then the Step transition. Submit a final report and required verification before completing the Run.
- Do not use Issue comments for mechanical Step progress or send model heartbeat spam. Reuse retained IDs and bounded context; reread only after external changes, handoff, conflicts, or lost context. A fresh session must resume from context, plan, Reports, checks, and links without the original transcript.
- Use development_context for bounded run context. Use implementation_plan_get/upsert/history for the durable issue plan; run-specific plan fields pin a plan revision without making the plan run-owned.
- Implementation tasks belong to the Issue. Run task reads include the current Run's attempt; task updates with a Run ID record that attempt. Keep Task Lists for project planning and Implementation Steps for Run execution.
- Compact context includes a bounded \`projectPhase\` summary when the Issue belongs to a Project Phase. It exposes run-local Implementation Steps as \`steps\`; the deprecated \`phases\` field is only a compatibility alias for those same records.
- Use implementation_tasks_sync only when the project's development policy enables native task sync. Identify the source with the session and harness key; supply a monotonically increasing native revision when the harness has one. Set authoritative=true only when the snapshot covers the complete native list; omitted tasks are then canceled in Projects while their native identity links remain available for later snapshots.
- Record delegation as child executions with parent and actor lineage before dispatch. Keep execution reports and verification evidence in Projects. Harness logs/transcripts are not captured by these tools.
- Register exact execution attribution: use the catalog key for the selected model variant (for example gpt-6-luna, not just gpt-6) and preserve the exact raw model identifier when it is more specific or the catalog has no matching key. Record provider, model, harness, and normalized/raw reasoning effort independently. Never infer a model variant or reasoning setting that the harness did not report.
- Preserve the existing Delivery run, step, brief, report, check, and activity resources as compatibility surfaces; new development records extend them rather than creating parallel delivery histories.

Formal GitHub policy:
- Every meaningful change remains tracked in 876 Projects. GitHub Issues are a selective formal subset, not required for every Projects issue.
- Publish only independently meaningful Bugs, Features, or substantial Tasks that remain understandable outside the current implementation run. Tiny fixes, implementation steps, briefs, agent assignments and verification follow-ups normally remain internal.
- Search existing open and closed GitHub issues first; prefer linking matching work. Never invent repository IDs or issue numbers.
- Use a reviewed publication preview before creating an issue unless the user explicitly approved the publication content. Recommend publication separately from creating it; default policy is suggest, never globally automatic.
- Formal descriptions contain requirements, expected outcomes, scope and completion criteria. Plans, worker instructions, agent/model attribution, reports and verification logs remain in Projects Delivery.
- Never publish secrets, private customer information or sensitive vulnerability details through normal issues.
- GitHub state is independent; do not close or reopen without an explicit request or intentional linked-PR workflow. Never complete Projects from GitHub closure.
- A fully resolving default-branch PR may use Fixes; partial PRs use Refs. Keep PR development links separate from formal external issue relationships.
- Use github_issue_preview before github_issue_publish, or github_issue_link for existing formal work. Use github_issue_get before an explicit github_issue_update; refresh changes only the local snapshot, and unlink only removes the relationship.

Guidance:
- Call workspace_get first for orientation and discovering valid project keys.
- Read labels and linked project context before proposing changes; labels identify target apps.
- Consult issue_events when you need historical state transitions or prior audit changes.
- Record decisions, progress, and questions with issue_comment.
- All issue descriptions and comment bodies must be formatted in Markdown.
- Prefer updating an existing issue (issue_update) over creating duplicates.
- Never close or re-status an issue unless explicitly requested.
- Use work_item_types_list and workflow_states_list to discover valid active keys before creating or updating issues.
- Use milestones_list with a project ID to discover valid Project Phase (Milestone) IDs.

Issue structure and dependencies:
- Epic is a WorkItemType on a normal Issue. Do not create a parallel Epic entity.
- Use parentIssue relationships for hierarchy and Milestones for product-facing Project Phases. A Cycle is a time box, not a delivery outcome.
- Treat IssueDependency edges as the canonical dependency graph. Dependency prose may explain intent, but it does not replace structured edges.
- When translating dependency plans, resolve every child to a real Issue ID or identifier before calling issue_dependency_create. Assign a Milestone only when it represents the Issue's real Project Phase.
- Keep objectives, scope, rationale and decisions in Markdown sections; use normalized fields and relationships for type, status, priority, hierarchy, Phase and dependencies.
- Use issue_dependencies_list to inspect edges and issue_dependency_create to add them; do not infer issue IDs from sequence labels such as 01 or 02.
`
