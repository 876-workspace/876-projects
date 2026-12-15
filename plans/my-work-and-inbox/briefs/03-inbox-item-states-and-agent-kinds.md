# Add Inbox item states, reasons and agent notification kinds

Issue: PROJ-876 · Plan: My Work and Inbox overhaul, Phase 3 · Worker: Duet

## Objective

Notifications support done, snooze, reason, actor and grouping, and the delivery module notifies the right person about agent changes that need them. This follows D04 and D05.

## Current code

- Model: `Notification` (`apps/api/prisma/schema/workflow-automation.prisma:105`), with `readAt` and `dedupeKey`.
- Routes: `GET /notifications` and `POST /notifications/:id/read` (`apps/api/src/modules/automation/automation.routes.ts:54,63`).
- Kinds: `NOTIFICATION_KINDS` (`sdk/src/types.ts:4480`).
- Preferences: `notification-preferences.service.ts`.
- Writers to copy: `apps/api/src/modules/code/code.notifications.ts` and `issues/issue-auto-close.notifications.ts`.

## Target

1. **Migration** (additive). Add these nullable columns:
   - `archived_at`
   - `snoozed_until`
   - `reason`
   - `actor_type`
   - `actor_id`
   - `group_key`

   Add the index `(tenant_id, user_id, archived_at, created_at)`, and backfill `reason` from `kind`. Use the repository's migration command and naming.
2. **Reasons**:
   - `mention`
   - `assigned`
   - `review-requested`
   - `comment-on-followed`
   - `status-on-followed`
   - `due-soon`
   - `decision-waiting`
   - `agent-needs-you`
   - `agent-failed`
   - `agent-review`
   - `triage`
   - `request`
   - `automation`
   - `system`

   Map every existing kind to one reason.
3. **Kinds**: add `agent.needs-input`, `agent.needs-approval`, `agent.failed`, `agent.stale` and `agent.ready-for-review`. Write them from the delivery module at the transitions in D04. The recipient is the Run's `createdByUserId`, and `dedupeKey` is `run:<runId>:<kind>:<executionId>`. Find the transition points in `apps/api/src/modules/delivery/` (run completion, execution status changes) and the stale sweep, if one exists. If none exists, report that and emit `agent.stale` from the place that marks presence expired.
4. **Routes**:
   - `GET /notifications?state=inbox|done|snoozed&reason=...&cursor=` returns grouped rows: latest item, count, group_key.
   - `POST /notifications/:id/done`
   - `POST /notifications/:id/undone`
   - `POST /notifications/:id/snooze` with `{ until }`
   - `POST /notifications/done` with a filter, for mark-all-done
   - `GET /notifications/counts` returns needs-action and unread counts

   Snoozed items whose time has passed come back unread when read. That is computed at read time, so no job is needed.
5. **Auto-done**: when the Decision is resolved, the Run moves on or the review request is cleared, mark the matching needs-action items done.
6. **Contracts**: SDK resource methods and schemas, and web client getters.

## Tests

- Repository: grouping, state filters, snooze return, mark-all with a filter.
- Delivery: one notification per transition, and no duplicates on retry.
- Preference opt-out respected.

## Constraints

- Work on branch `feat/my-work-and-inbox` (stacked phase branch `feat/my-work-and-inbox-<phase-slug>`), one PR into `feat/my-work-and-inbox`. Do the work yourself; never delegate to Claude Code or another agent.
- Read `plan.md` and every Decision in `decisions/` first. Decisions win over this Brief if they disagree; say so in the report.
- pnpm only. Pre-launch: no compatibility aliases, re-exports, deprecated routes or version fields.
- Search for an existing owner before adding a helper, component or contract.
- Prisma changes are additive only (dev and prod share one database).
- Conventional commits. No AI attribution trailers.

## Verification

Run and paste real output:

- the vitest files you added or changed, by path
- `pnpm --filter @876/projects typecheck`
- `pnpm --filter @876/projects-api typecheck`
- `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- `pnpm lint` on the changed files

UI phases also attach 390 px and 1440 px screenshots, light and dark, of every changed page.

## Deliverables

`plans/my-work-and-inbox/reports/<this brief file name>`, with these sections:

- Summary
- Changes
- Changed files
- Verification table
- Deviations
- Known limitations
