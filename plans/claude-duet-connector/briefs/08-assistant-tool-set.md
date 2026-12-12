# Assistant tool set for the Projects MCP connector

Issue: PROJ-778
Repository: 876-workspace/876-projects, branch feature/claude-duet-connector. Edit only there. Do not commit.
Decisions: D01, D07.
Starts after Briefs 04, 05, 06 and 07.

Read `AGENTS.md` first, then the ADR from Brief 05.

## Objective

Sixteen typed tools for listing, creating and updating issues and goals, exposed only on the connector
endpoint, each a thin wrapper over an existing operation.

## Current code

The six gateway tools (ADR 0006, 0007) in `mcp/src`; `UPDATE_ANNOTATIONS` in
`mcp/src/tool-definitions.ts`; operations in `mcp/src/operations/catalog.ts`.

## Target shape

All tools accept issue identifiers (BILLING-12), project keys (BILLING) and goal keys, dates as
YYYY-MM-DD, and `me` wherever a person is expected.

| Tool | Inputs | What it does | Type | Linear | Notion | Backed by |
| --- | --- | --- | --- | --- | --- | --- |
| get_me | none | Who is signed in, their organization and projects they belong to | Read | get_user (me) | notion-get-self | Token claims plus project.list |
| list_projects | query, status | Projects with key, status, health, lead and target date | Read | list_projects | notion-search | project.list |
| get_project | project | One project with its goals and issue counts | Read | get_project | notion-fetch | project.get |
| list_issues | project, status, priority, assignee, label, goal, query, updatedSince, limit, cursor | Search and filter issues | Read | list_issues, list_my_issues | notion-query-data-sources | issue.list (goal filter from Brief 07) |
| get_issue | issue, includeComments | One issue with status, labels, goal, comments and revision | Read | get_issue, list_comments | notion-fetch, notion-get-comments | issue.get |
| list_goals | project, status, query | Goals with owner, dates and progress | Read | list_projects (closest) | none | goal.list |
| get_goal | goal | One goal with exit criteria, issues and progress | Read | get_project (closest) | none | goal.get |
| list_issue_statuses | project | The workflow states issues can move to | Read | list_issue_statuses | none | workflow_state.list |
| list_labels | query | Labels for tagging issues | Read | list_issue_labels | none | label.list |
| list_members | project, query | People who can own goals or take issues | Read | list_users | notion-get-users | member.list (Brief 06) |
| create_issue | project, title, description, summary, status, priority, assignee, labels, goal, dueDate, parent | Files a new issue and returns its identifier and link | Write | create_issue | notion-create-pages | issue.create |
| update_issue | issue, any create field, expectedRevision | Changes fields, including moving status or reassigning | Write | update_issue | notion-update-page | issue.update |
| add_comment | issue or goal, body | Comments on an issue or a goal as the signed-in person | Write | create_comment | notion-create-comment | issue_comment.create, goal_comment.create (Brief 07) |
| create_goal | project, name, summary, description, owner, startDate, targetDate, parentGoal | Creates a goal; the key is made from the name | Write | create_project (closest) | notion-create-pages | goal.create |
| update_goal | goal, any create field, status (open, completed, canceled) | Changes a goal, including closing it | Write | update_project (closest) | notion-update-page | goal.update (status from Brief 07) |
| link_issues_to_goal | goal, issues (up to 25) | Puts existing issues under a goal | Write | update_issue per issue | none | issue.update with goalId, batched |

Annotations: every read tool sets `readOnlyHint: true`. create_issue, create_goal, add_comment and
link_issues_to_goal set `readOnlyHint: false, destructiveHint: false`. update_issue and update_goal set
`destructiveHint: true`, because they overwrite fields, matching `UPDATE_ANNOTATIONS`. All set
`openWorldHint: false`. Read tools require projects:read; write tools require projects:write (403
`insufficient_scope` otherwise, from Brief 03).

Descriptions speak to an assistant: plain names, short descriptions.

## Constraints

- Current schemas take Unix seconds; convert YYYY-MM-DD at the tool edge in the organization's time
  zone if one exists, otherwise UTC, and say which in the report.
- Pass `expectedRevision` through on updates.
- The stdio endpoint keeps the six gateway tools.

## Out of scope

Deletes (D07), dependencies and relations, cycles, initiatives, plans, docs, time and agent-session tools.

## Verification

- [ ] All 16 tools are listed on the connector endpoint with the annotations above, and none on stdio
- [ ] Each tool works without a describe call
- [ ] Dates are accepted and returned as YYYY-MM-DD
- [ ] Tests in the style of `mcp/src/protocol.test.ts` cover every tool over Streamable HTTP

## Deliverables

Code and tests on the branch, uncommitted. An Execution Report at `plans/claude-duet-connector/reports/NN-<brief name>.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations.
