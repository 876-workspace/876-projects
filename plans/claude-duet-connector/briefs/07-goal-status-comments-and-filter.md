# Goal status, goal comments and a goal filter for issue listing

Issue: PROJ-783, PROJ-784
Repository: 876-workspace/876-projects, branch feature/claude-duet-connector. Edit only there. Do not commit.
Another worker adds `member.list` at the same time (Brief 06). Rebase on its catalog changes if it lands first.

Read `AGENTS.md` first.

## Objective

The MCP server can close or cancel a goal, comment on a goal, and list a goal's issues.

## Current code

- `mcp/src/goal-tools.ts`: goal create and update schemas have no status field. The API accepts goal
  status open, completed and canceled (`goalStatusSchema` in
  `apps/api/src/modules/work-structure/work-structure.schemas.ts`).
- Goal comments exist in the API (`/goals/:id/comments` in `work-structure.routes.ts`) with no MCP
  operation; only `issue_comment.create` and `issue_comment.list` exist.
- `issuesListSchema` in `mcp/src/schemas.ts` filters by project, status, priority, workKind, assignee,
  label, parent, q, updatedSince, order, limit and startingAfter, not by goal.

## Target shape

1. `status` on goal.update (open, completed, canceled). PROJ-783.
2. `goal_comment.create` and `goal_comment.list` over the existing routes, in the SDK if missing.
   PROJ-784.
3. A `goal` filter on issue.list, in the API if missing. PROJ-784.

## Verification

- [ ] goal.update accepts status open, completed or canceled and the app shows the new status
- [ ] A comment can be created on and listed for a goal through the MCP server
- [ ] issue.list with a goal returns only that goal's issues

## Deliverables

Code and tests on the branch, uncommitted. An Execution Report at `plans/claude-duet-connector/reports/NN-<brief name>.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations.
