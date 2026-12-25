# Runs across an organization

## Objective

An orchestrator lists Runs of all projects it may read in one call, and a Run moves to its end without a separate step.

## Scope

- `apps/api/src/modules/delivery/delivery.routes.ts`, `delivery.controller.ts` (`listRuns`, line 311), the Run service, `delivery.repository.ts` (`listRunsByIssue`, line 211)
- `sdk/src/resources/delivery.ts` (`runs`), `sdk/src/types.ts`
- `mcp/src/schemas.ts` (`runsListSchema`, line 2676), `mcp/src/handlers.ts` (`handleRunsList`, `handleRunsComplete`), `tool-definitions.ts` (`run.list`)
- `apps/api/src/modules/delivery/delivery.lifecycle.ts`

The plan `runs-left-open` of another orchestrator closes old Runs. If its branch already has a list of Runs across projects, use that and do only section 3. Search with `git branch -r` and `git grep`.

## Requirements

### 1. Route

`GET /delivery/runs` with the guards that `/delivery/usage/summary` has: `requireInternalKey`, `requireModules('delivery')`, `attachOrganizationProjectScope()`. The Runs of an Issue keep their route.

| Query | Meaning |
| --- | --- |
| `status` | One or several Run statuses, or `open` for all that are not completed, canceled or failed |
| `project`, `goal`, `issue`, `plan` | Key or id |
| `issueStatus` | Category of the Issue's status, such as `completed`: finds open Runs of finished Issues |
| `createdBy` | User id |
| `updatedBefore`, `updatedSince` | Unix seconds |
| `limit`, `startingAfter` | 1 to 100, default 25 |

- Order: `updatedAt` descending, then `id`. The cursor uses both.
- Only projects in the caller's scope (`getRequestProjectAccessScope`). A project the caller may not read answers as not found, and its Runs are never counted.
- A row: `id`, `title`, `status`, `issueKey`, `issueTitle`, `issueStatus`, `projectKey`, `planId`, `updatedAt`, `openSessions`. One query with joins, and one for the counts of sessions.
- Look at the indexes of `Run`. Add one on tenant, status and `updatedAt` if there is none. Follow the schema checks.

### 2. MCP

`run.list` accepts the same names, and `issue` is no longer required. The text has one line per Run: `imprun_… implementing — PROJ-12 Customer list filters (done), 40 days old`. Correct its description. The rights stay `orchestratorRead('run.read')`; a worker bound to one project sees only that.

### 3. The step to verifying

`run.complete` with `completed` is refused today unless the Run is `verifying`. `TRANSITIONS_TO_VERIFYING` in `delivery.lifecycle.ts` already lists the steps that finalize takes.

- When `run.complete` is called for a Run that is `implementing` or `ready`, take these steps first, in the same transaction as the completion, and write their events. Use the function that finalize uses.
- All checks of the completion stay. When one refuses, the Run keeps its old status.
- `blocked` Runs are still refused, with the reason.

## Cases

| Call | Result |
| --- | --- |
| `run.list { status: "open", issueStatus: "completed" }` | Open Runs of finished Issues in all readable projects |
| Runs of an unreadable project | Absent, and not in a count |
| Two Runs with the same `updatedAt` across a page | Each once |
| Complete from `implementing`, checks good | Completed, with the event for `verifying` |
| Complete from `implementing`, a check missing | Refused, still `implementing` |

## Constraints

- Change only what this Brief names. Do not reformat or move other code.
- Do not commit, push, stash, switch branches or start other agents. The orchestrator commits after a review.
- No compatibility paths and no version fields.
- Follow `.agents/rules/testing.md`. Never weaken a test to make it pass.
- If a line named here has moved, search for the function name. If the function is gone, stop and write that in the report.

## Out of scope

Closing several Runs at once, and screens.

## Verification

- Database tests for each row, a caller of another tenant, and a worker's grant.
- MCP tests for the names and the text. Typecheck of the API, `sdk` and `mcp`.
- The reviewer reads the query for access line by line.

## Deliverables

The code, a migration if an index is needed, the tests, a changeset, and `plans/leaner-agent-calls/reports/08-runs-across-an-organization.md`.
