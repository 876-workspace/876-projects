import { z } from 'zod'

/** Every Notification kind a producer creates today. Unknown kinds are always delivered. */
export const NOTIFICATION_KINDS = [
  'mention',
  'client-grant-invite',
  'code.review-requested',
  'code.changes-requested',
  'code.checks-failed',
  'code.merged',
  'code.integration-disconnected',
  'update_reminder',
  'github_sync_conflict',
  'automation',
  'triage',
  'daily_review',
  'agent.needs-input',
  'agent.needs-approval',
  'agent.failed',
  'agent.stale',
  'agent.ready-for-review',
] as const

export const notificationKindSchema = z.enum(NOTIFICATION_KINDS)

export const updateNotificationPreferencesBodySchema = z.strictObject({
  /** Kinds to switch on or off; kinds not listed keep their current state. */
  kinds: z
    .partialRecord(notificationKindSchema, z.boolean())
    .refine((value) => Object.keys(value).length > 0, 'kinds is empty'),
})

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number]
export type UpdateNotificationPreferencesBody = z.infer<
  typeof updateNotificationPreferencesBodySchema
>
