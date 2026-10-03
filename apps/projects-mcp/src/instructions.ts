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
- Use milestones_list with a project ID to discover valid milestone IDs.
`
