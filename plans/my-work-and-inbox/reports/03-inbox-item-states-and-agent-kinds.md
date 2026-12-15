# Report: Inbox item states, reasons and agent notification kinds

Issue: PROJ-876 · Brief: `briefs/03-inbox-item-states-and-agent-kinds.md`

## Summary

Notifications now carry done, snooze, reason, actor and group. The Inbox list returns grouped rows with counts, and routes exist for done, undone, snooze, mark-all-done and counts. Five agent kinds are written from the delivery module to the person who started the Run. The migration is additive. No screen, layout or style changed.

## Changes

- **Migration** `20261215120000_notification_inbox_states`: nullable `archived_at`, `snoozed_until`, `reason`, `actor_type`, `actor_id`, `group_key`; index `(tenant_id, user_id, archived_at, created_at)`; backfill of `reason` from `kind` and of `group_key` from the subject; a CHECK on `actor_type`. Not applied to the shared database by this change.
- **Reasons** (`notification-reasons.ts`): the 14 reasons from the Brief, `reasonForKind` for every existing kind (also `project_updates_digest`, which the digest worker writes), the needs-action set (`agent-needs-you`, `review-requested`, `decision-waiting`) and the state rules. New items store `reason`, `actorType`, `actorId` and `groupKey` (default: the subject) at write time.
- **Routes**: `GET /notifications?userId&state=inbox|done|snoozed&reason&cursor&limit` (grouped rows), `GET /notifications/counts`, `POST /notifications/:id/done`, `/undone`, `/snooze` (`{ until }`), `POST /notifications/done` (filter: reason, kind, groupKey). Every one is limited to the caller's own Inbox; another person's item reads as not found. The read route got the same ownership check.
- **State at read time**: a snooze that has run out puts the item back in the Inbox, on top, and reads as unread. Opening it ends the snooze. No job.
- **Agent kinds**: `agent.needs-input`, `agent.needs-approval`, `agent.failed`, `agent.stale`, `agent.ready-for-review`, in the SDK and API kind lists and the preference list (labels added to the existing settings list). `dedupeKey` is `run:<runId>:<kind>:<executionId>`. Recipient: the Run's `createdByUserId`. Preferences opt out per kind through the existing check.
- **Where they are written** (`delivery.agent-notifications.ts`, `reconcileAgentNotifications`): after an Execution status changes (`updateExecution`), when a queued Execution fails to start (runtime service), when a Run completes (`completeRun`), and when a Decision is created or updated. Stale has no write path (presence expiring writes nothing), so the automation worker's periodic drain sweeps live Runs (`sweepAllAgentNotifications`). The function is idempotent and never throws into the caller.
- **Auto-done**: on each reconcile, `agent.needs-input`, `agent.needs-approval` and `agent.stale` items of the Run whose condition has passed are marked done. `agent.failed` and `agent.ready-for-review` stay until the person clears them (D05).
- **SDK**: `notifications.list` takes state, reason, cursor, limit; new `counts`, `done`, `undone`, `snooze`, `markAllDone`; schemas for the group, counts and bulk result.

## Changed files

Schema and migration: `workflow-automation.prisma`, `20261215120000_notification_inbox_states/migration.sql`.
SDK: `types.ts`, `contracts.ts`, `index.ts`, `resources/notifications.ts` and its test.
API: `automation.{controller,repository,routes,schemas,serializers,service}.ts`, `notification-reasons.ts`, `notification-preferences.schemas.ts`; `delivery.agent-notifications.ts`, `delivery.execution-service.ts`, `delivery.finalization-service.ts`, `delivery.plan-service.ts`, `delivery.runtime-service.ts`, `delivery/index.ts`; `agent-session.work-state.ts`; `workers/automation.ts`.
Web: label strings for the five kinds in `notification-preferences.tsx` (required by its `Record<NotificationKind, …>` type).
Tests: `notification.repository.test.ts`, `notification-reasons.test.ts`, `automation.service.test.ts`, `automation.routes.test.ts`, `delivery.agent-notifications.test.ts`, `automation.worker.test.ts`.

## Verification

See the pull request for pasted output.

## Deviations

- **`needs-input`** has no source in the Run or Execution model, so nothing writes `agent.needs-input` yet. The kind, reason, preference and auto-done exist.
- **`needs-approval` key**: the reference is the open Decision id, not an Execution id, because one Execution can raise several Decisions. All other kinds use the Execution id as the Brief says.
- **Stale** is written by the worker sweep, not from a transition (none exists).
- **Review requests cleared**: the Brief's auto-done also names a cleared review request. The code module writes `code.review-requested` once per pull request and nothing clears it today, so this change does not mark it done. Left open.
- `agent-session.work-state.ts` is the same resolver as in the My Work aggregate pull request. Here it defines its own state type so each pull request stands alone; the two files are otherwise identical, and the type is the only place to reconcile if one merges first.
- The list route returns grouped rows (each row is a notification plus `count` and `unreadCount`), so the existing pages keep working. They now show the Inbox state only (not Done or snoozed items), grouped.

## Known limitations

- The list reads at most the newest 1000 items of a state, then groups and pages in memory by cursor (the id of the last row).
- Migration not applied to the shared database here; it must run before the new columns are read in any environment.
- Three tests fail on `main` and still fail (`delivery.brief-context` ×2, `delivery.machine-repository` ×1); `post-body.test.tsx` does not load. None touch this change.
