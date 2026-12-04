# Add agent-created and agent-worked Issues to My Work

Issue: PROJ-303 · Plan: Projects statistics and insights, Phase 2 · Worker: claude2 Sonnet high

## Objective

My Work shows four things: every open Issue assigned to me; Issues created by me or by agents I launched; the Issues my agents are working on now; and my events and reminders. A section that failed, or whose module is off, says so. It never looks empty.

## Where you work

Only in `/root/wt/projects-insights` (branch `feat/projects-insights`; `node_modules` linked). Another worker is adding `apps/api/src/modules/statistics/`, `sdk/src/metrics/`, `sdk/src/resources/metrics.ts` and editing `sdk/src/client.ts`, `apps/api/src/http/routes.ts` and `src/lib/clients/projects.ts`. Don't touch those.

## The defect (verified 2026-12-04)

- `apps/api/src/modules/calendar/calendar.repository.ts:156` `listAssignedIssues` selects `assigneeUserId = userId` and `status notIn ['done','canceled']`. `calendar.service.ts` `getMyWork` (around line 1204) filters the same hard-coded strings again.
- Issues created by agents get `assigneeUserId: body.assigneeUserId ?? null` and `creatorUserId: actor.type === 'user' ? actor.id : null` (`apps/api/src/modules/issues/issues.service.ts:837-838`), so the owner's agent-created Issues have neither. Agent requests set `x-issue-actor-type: agent` and `x-issue-actor-id: <execution id>` (`apps/api/src/http/internal-auth.ts` around line 89), so those Issues carry `creatorActorType = 'agent'` and `creatorActorId = <execution id>`.
- `Execution` (`apps/api/prisma/schema/delivery.prisma:520`): `id`, `runId`, `assignedIssueId?`, `status` (`queued|running|completed|failed|canceled|quota-exhausted|killed|interrupted`). `Run` (`delivery.prisma:51`): `id`, `issueId`, `projectId`, `createdByUserId?`.
- With the `calendar` module off, `getMyWork` returns empty `upcomingEvents` and `dueReminders`, and the page shows "No upcoming events". With `issues` off, it returns no Issues and shows "No assigned work items".
- Contract: `myWorkSchema` and `myWorkIssueSchema` in `sdk/src/types.ts:2883-2913`. Resource: `sdk/src/resources/my-work.ts`. Controller: `calendar.controller.ts` around line 268 (checks the session user). Page: `src/app/(app)/my-work/page.tsx`. Sections: `src/features/projects/components/my-work-sections.tsx`.
- Workflow categories: `listWorkflowStates(organizationId)` (`apps/api/src/modules/work-structure/index.js`) returns states with `category` in `backlog|unstarted|started|completed|canceled`. Home already uses it (`apps/api/src/modules/home-dashboard/home-dashboard.service.ts` around line 40).

## Decisions you must follow

- Open = workflow category backlog, unstarted or started. Never compare `status` strings.
- No automatic assignment. Don't change `issues.service.ts`.
- Agent work is found through runs: an Issue is "created by my agents" when `creatorActorType = 'agent'` and the execution `creatorActorId` belongs to a run whose `createdByUserId` is me. "My agents' work" = open Issues that are the `assignedIssueId` of an execution with status `queued` or `running` on a run I created, or the `issueId` of such a run when the execution has no `assignedIssueId`.
- Errors and disabled modules are not empty data.

## Requirements

1. **Contract** (`sdk/src/types.ts`, only the My Work block). Replace `assignedIssues` with:
   - `assigned`, `created`, `agentWork`: each `{ items: MyWorkIssue[], totalCount: number, hasMore: boolean }`.
   - `MyWorkIssue` gains `priority`, `statusCategory` (`backlog|unstarted|started`), `projectKey: string | null` and `updatedAt`.
   - `agentWork` items also carry `execution: { id, status, startedAt: number | null }`.
   - `sectionErrors` covers `assigned`, `created`, `agentWork`, `upcomingEvents` and `dueReminders`.
   - Add `modules: { issues: boolean, calendar: boolean }` so the UI can say a module is off.
   - No backward-compatible field.
2. **Repository** (`calendar.repository.ts`). Three read-only queries, each restricted by tenant, `deletedAt: null`, open `workflowStateId`s and the caller's readable projects:
   - assigned to me;
   - created by me or my agents. Resolve my agents' executions with one query joining executions to runs, never one query per Issue;
   - my agents' current work.

   Order by priority, then `updatedAt` desc. Limit 50 per section and return `totalCount` from a `count` with the same filter, so nothing is silently cut off. Remove `listAssignedIssues`.
3. **Service** (`getMyWork`). Resolve workflow states once. Run the three Issue sections concurrently. Put a failed section in `sectionErrors` without failing the others. Apply the project access scope the controller already passes (see how `calendar.controller.ts` filters by `getRequestProjectAccessScope`; move that filtering into the queries if it currently filters after the fact).
4. **SDK resource** (`sdk/src/resources/my-work.ts`): parse the new schema and update its tests.
5. **UI** (`my-work-sections.tsx`, `my-work/page.tsx`). Cards: Assigned to me, Created by me or my agents, My agents' work, Upcoming events, Reminders.
   - Each Issue row: key, title, project key, priority and either the due date or the status category in words.
   - Agent rows add the execution status ("Running", "Queued").
   - When `totalCount > items.length`, show "Showing 50 of N" with a link to the Issues list filtered to that view (`/issues?assignee=me` or the nearest existing filter).
   - Copy: a disabled module reads "Calendar is turned off for this organization." and the like; an error reads "This section could not be loaded" with the message; a real empty reads "Nothing assigned to you".
   - Keep the current layout grid. Headline tiles come in a later phase; don't add them.
6. **Tests.**
   - Service: assigned only; created by me; created by my agent (via run); agent work from a running execution; a renamed workflow state still counts as open; a completed-category state is excluded; a failing section sets `sectionErrors` while the others return; calendar module off sets `modules.calendar = false`.
   - Component: each state and the "Showing 50 of N" case.
   - SDK resource test.

## Constraints

- No Prisma schema changes, migrations or `prisma` commands. Don't run `*-db` test configs. Before any command, set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`.
- Don't edit: `src/features/{fleet,agents,delivery}/**`, `apps/api/src/modules/{delivery,agent-sessions,execution-requests,issues,statistics,home-dashboard}/**`, `apps/api/prisma/**`, `src/design-system/theme/tokens.css`, `sdk/src/resources/{machines,delivery,metrics}.ts`, `sdk/src/client.ts`. In `sdk/src/types.ts` change only the My Work block.
- Use existing design-system components (`Card`, `Callout`, `Skeleton`, `Badge`, `ListRow` if it fits). Use no raw colours; there is a test that fails on them.
- Heavy commands only through `eight76 heavy`; vitest by path with `--maxWorkers=1`.
- Don't commit, push, switch branches, stash or reset.

## Out of scope

Headline counts, Home changes, default assignment of agent Issues, Reviewing and Following sections (no reviewer or follower field is used for My Work yet).

## Verification

Report real output for:

- `pnpm --filter @876/projects typecheck`
- `pnpm --filter @876/projects-api typecheck`
- web `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- the calendar service tests, the SDK my-work tests and the My Work component tests, by path

## Deliverables

Write `plans/projects-insights/reports/02-my-work-assigned-created-and-agent-work.md` with Summary, Changes, Changed files, a Verification table, Deviations and Known limitations. Say whether runs reliably carry `createdByUserId` (look at where runs are created in `apps/api/src/modules/delivery/` and report the paths that leave it null). Read that code; don't edit it.
