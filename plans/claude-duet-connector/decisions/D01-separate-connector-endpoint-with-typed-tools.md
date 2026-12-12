# Separate connector endpoint with typed assistant tools

Issue: PROJ-779 (the ADR), PROJ-778 (the tools)

## Context

ADR 0006 fixes six gateway MCP tools (projects_context, projects_read, projects_write,
projects_describe, projects_workflow, projects_session) and ADR 0007 says every caller sees one stable
tool list. The model names a resource and action (such as `issue.create`) and calls projects_describe
first for its input shape. Claude sets permissions per tool (Always allow, Needs approval, Blocked) and
reads annotations (readOnlyHint, destructiveHint) to decide how to treat a call. With the gateway tools,
one setting on projects_write covers both creates and deletes.

## Decision

The connector endpoint (`/mcp` over HTTP) exposes 16 typed tools: get_me, list_projects, get_project,
list_issues, get_issue, list_goals, get_goal, list_issue_statuses, list_labels, list_members,
create_issue, update_issue, add_comment, create_goal, update_goal, link_issues_to_goal. Each is a thin
wrapper over an operation the MCP server already registers. The stdio endpoint for coding agents keeps
the six gateway tools unchanged. A new ADR in `.agents/adr/` records this beside 0006 and 0007.

## Rationale

- Each tool gets its own permission setting, so people can allow "create issue" without allowing deletes.
- Claude skips the projects_describe round trip.
- Names and descriptions speak to an assistant rather than a coding agent.
- Linear's connector works this way with 22 tools.

## Alternatives considered

- Keep the six gateway tools: works, but no per-tool permissions, an extra round trip and coding-agent
  wording.
- Notion's model, about 70 tools: mostly pages, databases, calendars and agents that 876 Projects
  doesn't have.

## Consequences

Two tool lists to keep in step with the operation catalog. New connector tools are added one at a time.
