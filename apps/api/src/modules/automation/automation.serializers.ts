import {
  automationDateOffsetSchema,
  type AutomationDateOffset,
  type NotificationReason,
} from '@876/projects/contracts'
import {
  NOTIFICATION_REASONS,
  reasonForKind,
  snoozeElapsed,
} from './notification-reasons.js'
import type { SealedValue } from '../../platform/secure-field.js'
import type {
  AutomationAction,
  AutomationTrigger,
} from './automation.schemas.js'
import type { DevelopmentConditions } from './automation.development.js'

type Timestamp = bigint | number

export type AutomationRuleRow = {
  id: string
  tenantId: string
  projectId: string | null
  name: string
  enabled: boolean
  trigger: string
  dateOffset?: unknown
  conditions: unknown
  actions: unknown
  webhookSecret: unknown
  mode?: string
  priority?: number
  teamId?: string | null
  developmentConditions?: unknown
  savedByUserId?: string | null
  createdAt: Timestamp
  updatedAt: Timestamp
}

export type AutomationEventRow = {
  id: string
  tenantId: string
  type: string
  subjectType: string
  subjectId: string
  payload: unknown
  causationDepth: number
  attempts: number
  claimedAt: Timestamp | null
  processedAt: Timestamp | null
  nextAttemptAt: Timestamp | null
  createdAt: Timestamp
}

export type AutomationRunRow = {
  id: string
  tenantId: string
  ruleId: string
  eventId: string
  status: string
  errorCode: string | null
  attempt: number
  responseCode: number | null
  deliveryId?: string | null
  issueId?: string | null
  selectedReason?: string | null
  skipReason?: string | null
  startedAt: Timestamp
  finishedAt: Timestamp
  durationMs: number
  createdAt: Timestamp
}

export type NotificationRow = {
  id: string
  tenantId: string
  userId: string
  kind: string
  title: string
  subjectType: string | null
  subjectId: string | null
  readAt: Timestamp | null
  archivedAt: Timestamp | null
  snoozedUntil: Timestamp | null
  reason: string | null
  actorType: string | null
  actorId: string | null
  groupKey: string | null
  createdAt: Timestamp
}

export type SerializedAutomationRule = {
  object: 'projects.automation-rule'
  id: string
  projectId: string | null
  name: string
  enabled: boolean
  trigger: AutomationTrigger
  dateOffset?: AutomationDateOffset
  conditions: Array<{
    fieldKey: string
    op: string
    value?: string | string[]
  }>
  actions: AutomationAction[]
  hasWebhookSecret: boolean
  mode: 'active' | 'shadow'
  priority: number
  teamId: string | null
  developmentConditions: DevelopmentConditions
  createdAt: number
  updatedAt: number
}

export type SerializedAutomationRun = {
  object: 'projects.automation-run'
  id: string
  ruleId: string
  eventId: string
  status: 'succeeded' | 'failed' | 'skipped' | 'SHADOW_ONLY'
  errorCode: string | null
  attempt: number
  responseCode: number | null
  deliveryId: string | null
  issueId: string | null
  selectedReason: string | null
  skipReason: string | null
  startedAt: number
  finishedAt: number
  durationMs: number
}

export type SerializedNotification = {
  href?: string
  object: 'projects.notification'
  id: string
  userId: string
  kind: string
  category: NotificationCategory
  reason: NotificationReason
  actorType: 'user' | 'agent' | 'automation' | null
  actorId: string | null
  groupKey: string | null
  title: string
  subjectType: string | null
  subjectId: string | null
  readAt: number | null
  archivedAt: number | null
  snoozedUntil: number | null
  createdAt: number
}

/** One Inbox row: the latest item of a group, and how many items the group holds. */
export type SerializedNotificationGroup = SerializedNotification & {
  count: number
  unreadCount: number
}

function parseConditions(value: unknown) {
  if (!Array.isArray(value)) return []
  return value as SerializedAutomationRule['conditions']
}

function parseActions(value: unknown): AutomationAction[] {
  if (!Array.isArray(value)) return []
  return value as AutomationAction[]
}

export function serializeAutomationRule(
  row: AutomationRuleRow
): SerializedAutomationRule {
  const dateOffset = automationDateOffsetSchema.safeParse(row.dateOffset)
  return {
    object: 'projects.automation-rule',
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    enabled: row.enabled,
    trigger: row.trigger as AutomationTrigger,
    ...(row.trigger === 'date-offset' && dateOffset.success ? { dateOffset: dateOffset.data } : {}),
    conditions: parseConditions(row.conditions),
    actions: parseActions(row.actions),
    hasWebhookSecret: row.webhookSecret !== null,
    mode: row.mode === 'shadow' ? 'shadow' : 'active',
    priority: row.priority ?? 0,
    teamId: row.teamId ?? null,
    developmentConditions: (row.developmentConditions ?? {}) as DevelopmentConditions,
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  }
}

export function serializeAutomationRun(
  row: AutomationRunRow
): SerializedAutomationRun {
  return {
    object: 'projects.automation-run',
    id: row.id,
    ruleId: row.ruleId,
    eventId: row.eventId,
    status: row.status as SerializedAutomationRun['status'],
    errorCode: row.errorCode,
    attempt: row.attempt,
    responseCode: row.responseCode,
    deliveryId: row.deliveryId ?? null,
    issueId: row.issueId ?? null,
    selectedReason: row.selectedReason ?? null,
    skipReason: row.skipReason ?? null,
    startedAt: Number(row.startedAt),
    finishedAt: Number(row.finishedAt),
    durationMs: row.durationMs,
  }
}

export type NotificationCategory = 'code' | 'activity'

/** Preference category of an Inbox item; `code` covers GitHub pull request events. */
export function notificationCategory(kind: string): NotificationCategory {
  return kind.startsWith('code.') ? 'code' : 'activity'
}

const ACTOR_TYPES = ['user', 'agent', 'automation'] as const

/** `now` is unix seconds; a snooze that has run out reads as unread again. */
export function serializeNotification(
  row: NotificationRow,
  now: number = Math.floor(Date.now() / 1000)
): SerializedNotification {
  const resurfaced = snoozeElapsed(row, now)
  const actorType = ACTOR_TYPES.find((type) => type === row.actorType) ?? null
  return {
    object: 'projects.notification',
    id: row.id,
    userId: row.userId,
    kind: row.kind,
    category: notificationCategory(row.kind),
    reason: (NOTIFICATION_REASONS as readonly string[]).includes(row.reason ?? '')
      ? (row.reason as NotificationReason)
      : reasonForKind(row.kind),
    actorType,
    actorId: row.actorId,
    groupKey: row.groupKey,
    title: row.title,
    subjectType: row.subjectType,
    subjectId: row.subjectId,
    readAt: row.readAt === null || resurfaced ? null : Number(row.readAt),
    archivedAt: row.archivedAt === null ? null : Number(row.archivedAt),
    snoozedUntil: row.snoozedUntil === null ? null : Number(row.snoozedUntil),
    createdAt: Number(row.createdAt),
  }
}

export function readRuleSecret(row: {
  webhookSecret: unknown
}): SealedValue | null {
  return parseSealedSecret(row.webhookSecret)
}

export function parseSealedSecret(value: unknown): SealedValue | null {
  if (typeof value !== 'object' || value === null) return null
  const record = value as Record<string, unknown>
  if (
    typeof record.ciphertext !== 'string' ||
    (record.keyId !== null && typeof record.keyId !== 'string') ||
    typeof record.provider !== 'string'
  )
    return null
  return {
    ciphertext: record.ciphertext,
    keyId: record.keyId as string | null,
    provider: record.provider,
  }
}
