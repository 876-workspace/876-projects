TITLE: Assistant tool set for the Projects MCP connector
TYPE: Feature
SUMMARY: Sixteen typed tools for listing, creating and updating issues and goals, modelled on Linear's connector, each a thin wrapper over an existing operation.

## Problem or use case

The six gateway tools (ADR 0006 and 0007) make the model call projects_describe for every input shape, give Claude one permission setting for both creates and deletes (projects_write), and are worded for coding agents. Claude sets permissions per tool (Always allow, Needs approval, Blocked) and reads annotations to decide how to treat a call. (read)

## Proposed capability

Sixteen typed tools in `mcp/src`, exposed only on the connector endpoint. All accept issue identifiers (BILLING-12), project keys (BILLING) and goal keys, dates as YYYY-MM-DD, and `me` wherever a person is expected.

| Tool | Inputs | What it does | Type | Linear | Notion | Backed by today |
| --- | --- | --- | --- | --- | --- | --- |
| get_me | none | Who is signed in, their organization and projects they belong to | Read | get_user (me) | notion-get-self | Token claims plus project.list |
| list_projects | query, status | Projects with key, status, health, lead and target date | Read | list_projects | notion-search | project.list |
| get_project | project | One project with its goals and issue counts | Read | get_project | notion-fetch | project.get |
| list_issues | project, status, priority, assignee, label, goal, query, updatedSince, limit, cursor | Search and filter issues | Read | list_issues, list_my_issues | notion-query-data-sources | issue.list (no goal filter yet) |
| get_issue | issue, includeComments | One issue with status, labels, goal, comments and revision | Read | get_issue, list_comments | notion-fetch, notion-get-comments | issue.get |
| list_goals | project, status, query | Goals with owner, dates and progress | Read | list_projects (closest) | none | goal.list |
| get_goal | goal | One goal with exit criteria, issues and progress | Read | get_project (closest) | none | goal.get |
| list_issue_statuses | project | The workflow states issues can move to | Read | list_issue_statuses | none | workflow_state.list |
| list_labels | query | Labels for tagging issues | Read | list_issue_labels | none | label.list |
| list_members | project, query | People who can own goals or take issues | Read | list_users | notion-get-users | Gap: no member operation |
| create_issue | project, title, description, summary, status, priority, assignee, labels, goal, dueDate, parent | Files a new issue and returns its identifier and link | Write | create_issue | notion-create-pages | issue.create |
| update_issue | issue, any create field, expectedRevision | Changes fields, including moving status or reassigning | Write | update_issue | notion-update-page | issue.update |
| add_comment | issue or goal, body | Comments on an issue or a goal as the signed-in person | Write | create_comment | notion-create-comment | issue_comment.create; gap for goals |
| create_goal | project, name, summary, description, owner, startDate, targetDate, parentGoal | Creates a goal; the key is made from the name | Write | create_project (closest) | notion-create-pages | goal.create |
| update_goal | goal, any create field, status (open, completed, canceled) | Changes a goal, including closing it | Write | update_project (closest) | notion-update-page | goal.update; gap for status |
| link_issues_to_goal | goal, issues (up to 25) | Puts existing issues under a goal | Write | update_issue per issue | none | issue.update with goalId, batched |

**Annotations:** every read tool sets `readOnlyHint: true`. create_issue, create_goal, add_comment and link_issues_to_goal set `readOnlyHint: false, destructiveHint: false`. update_issue and update_goal set `destructiveHint: true`, because they overwrite fields, matching the existing UPDATE_ANNOTATIONS in `mcp/src/tool-definitions.ts`. All set `openWorldHint: false`.

Descriptions speak to an assistant: plain tool names and short descriptions.

## Alternatives considered

Keep the six gateway tools: works, but no per-tool permissions, an extra describe round trip, and coding-agent wording. Notion's connector has about 70 tools, mostly for pages, databases, calendars and agents 876 Projects doesn't need; Linear's has 22 and is the closer model.

## Context

Gap 3; build plan step 3. Size: M (inferred). Needs the member list, goal status, goal comments and goal filter issues for full coverage, and the ADR issue because ADR 0007 says every caller sees one tool list.

Check before building: every tool takes ISO dates (YYYY-MM-DD); the current schemas take Unix seconds.

## Acceptance criteria

- [ ] All 16 tools are listed on the connector endpoint with the annotations above
- [ ] Each tool works without a describe call
- [ ] Dates are accepted and returned as YYYY-MM-DD
- [ ] Tests in the style of `mcp/src/protocol.test.ts` cover every tool over Streamable HTTP

## Out of scope

Deletes (do them in the app), dependencies and relations, cycles, initiatives, plans, docs, time and the agent-session tools. Each can be added later as one more typed tool.
