# Closed issues feed data for Home

Plan: Home recently completed feed of closed issues across the organization, Phase 1

## Objective

`GET` Home dashboard returns `recentlyCompleted`: a 24-hour count of closed issues split by agents and people, and up to five rows of closed issues, newest first, with bursts rolled up, for the scope the viewer asks for. Only issues the viewer can read are included.

## Scope

Edit `apps/api/prisma/schema/` (the `Issue` model), a new migration in `apps/api/prisma/migrations/`, `apps/api/src/modules/home-dashboard/`, `apps/api/src/modules/issues/` (only a repository query for recent closes if no existing function fits), `sdk/src/home-dashboard.ts`, `sdk/src/resources/home-dashboard.ts` if the query changes, a `.changeset/` file, their tests and the report file.

## Current code

- `home-dashboard.service.ts` `retrieveHomeDashboard` builds the issue read scope (`readableTeamIds`, `issueScope`) and the member filter (`memberUserId`), and calls `listRecentFinishedWork` for `recentWork` when `query.includeDelivery`.
- `home-dashboard.recent-work.ts` holds `resolveModel`, `resolveHarness` and `loadRecentWorkCatalog`/`loadRecentWorkPeople` (in the service) for names and avatars.
- `Issue.completedAt` is set by `issueLifecycle` (`issues/issue-lifecycle.ts`). A close writes an `IssueEvent` of type `closed` with `actorType` and `actorId` (`issues.service.ts`, the `status-changed` block; `issues.repository.ts` `createEvent`).
- Workflow state categories come from `listWorkflowStates`.

## Requirements

1. Add `@@index([tenantId, completedAt])` to `model Issue` and a migration that creates it (D09).
2. Query closed issues for the tenant: state category `completed`, `completedAt` not null, not archived or deleted, inside the viewer's read scope (D02, D03). Order by `completedAt` desc, id desc. Read at most 200.
3. Scope (D07): add `completedScope: 'everyone' | 'projects' | 'mine'` to `homeDashboardQuerySchema`, default `everyone`. `projects` limits to projects where the viewer is a member; `mine` limits to issues assigned to the viewer.
4. Counts (D04): total, agents and people for closes with `completedAt` in the last 24 hours, in the same scope. Use a count query, not the 200-row read.
5. Closing actor (D06): for the returned issues, read the newest `closed` event each in one query. Resolve users through the existing people lookup and execution ids through the execution rows plus `resolveModel` and `resolveHarness`. Confirm how Run completion records closes; if those events carry no execution id, link the close to the issue's newest completed execution that finished at or before `completedAt`, and record what you found in the report.
6. Rollup (D05): group newest first by same actor and same project with gaps of 60 minutes or less; return up to five rows. Put the rule in a pure function with its own tests.
7. Contract (D08): add `recentlyCompleted` to `homeDashboardSchema` with `windowSeconds`, `scope`, `counts { total, agents, people }` and `rows`. A row has `kind: 'issue' | 'group'`, `actor` (`{ kind: 'person', userId, name, avatar }`, `{ kind: 'agent', model, harness }` or null), `project { id, key, name }`, `completedAt` (newest), `count` and `issues` (id, identifier, title, completedAt; all issues for a group, one for an issue row). Remove `recentWork`, `homeRecentWorkSchema` and Home's call to `listRecentFinishedWork`. Remove `includeDelivery` only if nothing else reads it. Add a changeset.

## Constraints

- No new table. Reuse the existing scope, member and catalog code.
- `pnpm check:database` must show no violations beyond the 11 already on `main`.
- Unresolved names or models are omitted, never shown as ids.

## Behaviour table

| Case | Result |
| --- | --- |
| Issue closed by a person 10 minutes ago | issue row with the person |
| 12 closes by one agent model in one project, 5 to 20 minutes apart | one group row, count 12 |
| Same agent, two projects | two rows |
| Two closes by one person 90 minutes apart | two rows |
| Issue cancelled | not shown, not counted |
| Issue closed, then reopened | not shown, not counted |
| Issue in a project the viewer cannot read | not shown, not counted |
| `completedScope=mine`, issue assigned to someone else | not shown |
| Close 30 hours ago | can show as a row, not counted |

## Verification

Run only the home-dashboard module tests, the issues tests you touch, `sdk/src/resources/home-dashboard.test.ts`, and `pnpm check:database` compared with `main`. Do not run the whole suite or a repository-wide typecheck.

## Out of scope

The web card (Phase 2), the Issues list sort (Phase 3), digests.

## Deliverables

The code above and `plans/home-recently-completed-feed/reports/01-closed-issues-feed-data-for-home.md` with Summary, Changes, Changed files, Verification, Deviations and Known limitations.
