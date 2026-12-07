# Automatic assignee on status change and Run start

Issue: PROJ-659 · Plan: Automatic assignee for Issues worked by agents, Phase 1 · Worker: Neon high
Decisions: D01, D02

## Objective

When an agent, API or MCP caller moves an unassigned Issue into a started, review or done state, or a Run or agent session starts on it, the server sets `assigneeUserId` to the person the work is for, in the same transaction, with one history event naming the reason.

## Where you work

`/root/wt/automatic-assignee`, branch `feat/automatic-assignee`. Edit `apps/api/src/modules/issues/`, `apps/api/src/modules/delivery/` (only the Run start path) and their tests, plus the report file. Do not commit. Do not touch `src/`, `sdk/` or `cli/` unless a type must be exported, and say so in the report.

## Current code

- `apps/api/src/modules/issues/issues.service.ts` `update()` builds `eventsToWrite` and `updateParams` (around lines 1400 to 1760). It already emits `assigned` and `unassigned` events from `body.assigneeUserId` (about line 1563). `IssueMutationContext` (line 71) carries `actor`, `membershipId`, `transaction`.
- `assigneeUserId: null` in the body means explicit unassign. `undefined` means not mentioned.
- The Run creator is `createdByUserId`, resolved in `apps/api/src/modules/delivery/delivery.controller.ts` (`resolveRunCreatorUserId`, used at lines 337 and 1144).
- `IssueActor` and `mutationActor` in `issues.service.ts` say whether the caller is an agent, a person or an integration. Read them first.

## Target shape

1. One function `resolveAutomaticAssignee({ existing, body, context, status })` in a new file `issues/issues.auto-assignee.ts`. It returns a user id or null. It returns null when `existing.assigneeUserId` is set, when `body.assigneeUserId !== undefined`, when the actor is a person using the web app, when the project setting is off, or when no human can be resolved (D01).
2. In `update()`, call it when the status category moves from unstarted or backlog to started, or the target status is a review or done state and the Issue is unassigned. If it returns an id, set `updateParams.assigneeUserId` and push the existing `assigned` event with metadata `{ automatic: true, reason, sessionId?, runId? }`. Same transaction, one event.
3. On Run start and agent session start for an Issue, call the same assignment through `update()` so history and notifications stay single. Find the Run start path in `delivery/` and keep the change to one call.
4. Setting: a boolean project setting `autoAssignAgentWork`, default true. Reuse the existing project settings storage; add no new table. If a migration is unavoidable, stop and report instead.
5. The tool result of the update returns the final assignee already; confirm it does.

## Behaviour table

| Existing assignee | Body assignee | Actor | Status move | Result |
| --- | --- | --- | --- | --- |
| none | not mentioned | agent or API with Run creator | To do to In progress | assigned to Run creator, one event |
| none | not mentioned | personal token, no Run | To do to In progress | assigned to token owner |
| none | not mentioned | service token, no Run | any | unchanged |
| none | null | any | any | unchanged, stays unassigned |
| someone | not mentioned | any | any | unchanged |
| none | not mentioned | person in the web app | any | unchanged |
| none | not mentioned | agent | In progress to Done, still unassigned | assigned |

## Tests

Add tests in the issues module for every row of the table, one for the setting off, one that asserts a single history event and a single notification, and one for two agents on one Issue where the first assignment sticks. Run only the issues and delivery tests that cover the files you changed. Do not run the whole API suite and do not run `tsc` on the repository.

## Out of scope

Backfilling Done Issues, the web app, SDK and CLI changes, deploying.

## Report

Write `plans/automatic-assignee/reports/01-automatic-assignee-on-status-change-and-run-start.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations.
