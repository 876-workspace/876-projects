import type {
  NotificationReason,
  NotificationState,
} from '@876/projects/contracts'

export { NOTIFICATION_REASONS } from '@876/projects/contracts'
export type { NotificationReason, NotificationState }

/** Every kind a producer creates today maps to exactly one reason. */
const REASON_BY_KIND: Readonly<Record<string, NotificationReason>> = {
  mention: 'mention',
  'client-grant-invite': 'system',
  'code.review-requested': 'review-requested',
  'code.changes-requested': 'status-on-followed',
  'code.checks-failed': 'status-on-followed',
  'code.merged': 'status-on-followed',
  'code.integration-disconnected': 'system',
  update_reminder: 'due-soon',
  project_updates_digest: 'status-on-followed',
  github_sync_conflict: 'system',
  automation: 'automation',
  triage: 'triage',
  daily_review: 'system',
  'agent.needs-input': 'agent-needs-you',
  'agent.needs-approval': 'agent-needs-you',
  'agent.failed': 'agent-failed',
  'agent.stale': 'agent-failed',
  'agent.ready-for-review': 'agent-review',
}

export function reasonForKind(kind: string): NotificationReason {
  return REASON_BY_KIND[kind] ?? 'system'
}

/** Reasons that ask the person to act; they count toward the needs-action badge. */
export const NEEDS_ACTION_REASONS: readonly NotificationReason[] = [
  'agent-needs-you',
  'review-requested',
  'decision-waiting',
]

export type NotificationActorType = 'user' | 'agent' | 'automation'

/**
 * Where an item sits at `now` (unix seconds). Computed on every read, so a
 * snooze that has run out needs no job: the item is simply back in the Inbox.
 */
export function notificationState(
  row: {
    archivedAt: bigint | number | null
    snoozedUntil: bigint | number | null
  },
  now: number
): NotificationState {
  if (row.archivedAt !== null) return 'done'
  if (row.snoozedUntil !== null && Number(row.snoozedUntil) > now)
    return 'snoozed'
  return 'inbox'
}

/** A snooze that has run out brings the item back unread. */
export function snoozeElapsed(
  row: { snoozedUntil: bigint | number | null },
  now: number
): boolean {
  return row.snoozedUntil !== null && Number(row.snoozedUntil) <= now
}
