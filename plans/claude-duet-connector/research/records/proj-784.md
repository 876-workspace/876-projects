TITLE: Goal comments and a goal filter for issue listing
TYPE: Enhancement
SUMMARY: Add MCP operations for goal comments over the existing API routes, and a goal filter on issue.list.

## Current behaviour

- Goal comments exist in the API (`/goals/:id/comments` in `work-structure.routes.ts`) but have no MCP operation; only `issue_comment.create` and `issue_comment.list` exist. (read)
- `issuesListSchema` in `mcp/src/schemas.ts` filters by project, status, priority, workKind, assignee, label, parent, q, updatedSince, order, limit and startingAfter, but not by goal. (read)

## Proposed change

- Add `goal_comment.create` and `goal_comment.list` over the existing routes, so `add_comment` works on goals and `get_goal` can show comments.
- Add a `goal` filter to issue.list, so `list_issues` and `get_goal` can show "issues under this goal".

## Context

Gap 8; build plan step 3. Size: S (inferred).

## Acceptance criteria

- [ ] A comment can be created on and listed for a goal through the MCP server
- [ ] issue.list with a goal returns only that goal's issues
