import { createHash } from 'node:crypto'
import {
  automationDateOffsetSchema,
  type AutomationDateOffset,
} from '@876/projects/contracts'
import { z } from 'zod'

export const DATE_OFFSET_TRIGGER = 'date-offset'
const DAY_SECONDS = 86400
const MAX_LOOKBACK_SECONDS = DAY_SECONDS * 2

export function isDateOffsetActionSupported(
  type: string,
  field: AutomationDateOffset['field']
) {
  return (
    type === 'notify' ||
    (dateOffsetSubject(field) === 'work-item' &&
      ['set-field', 'assign', 'add-label', 'remove-label'].includes(type))
  )
}

export function dateOffsetSubject(field: AutomationDateOffset['field']) {
  if (field.startsWith('issue.')) return 'work-item' as const
  if (field.startsWith('goal.')) return 'goal' as const
  return 'project' as const
}

export function dateOffsetRange(
  now: number,
  updatedAt: number,
  offset: AutomationDateOffset
) {
  const delta = offset.days * DAY_SECONDS
  const floor = Math.max(now - MAX_LOOKBACK_SECONDS, updatedAt)
  return { from: floor - delta, to: now - delta }
}

export function computeDateOffsetTime(
  anchor: number,
  offset: AutomationDateOffset
) {
  return anchor + offset.days * DAY_SECONDS
}

export const dateOffsetPayloadSchema = z.object({
  organizationId: z.string().min(1),
  projectId: z.string().nullable(),
  teamId: z.string().nullable(),
  ruleId: z.string().min(1),
  ruleUpdatedAt: z.number().int().nonnegative(),
  dateOffset: automationDateOffsetSchema,
  anchor: z.number().int().nonnegative(),
  scheduledAt: z.number().int().nonnegative(),
})
export type DateOffsetPayload = z.infer<typeof dateOffsetPayloadSchema>

export function dateOffsetEventId(
  tenantId: string,
  subjectId: string,
  payload: DateOffsetPayload
) {
  const digest = createHash('sha256')
    .update(
      JSON.stringify([
        tenantId,
        payload.ruleId,
        subjectId,
        payload.dateOffset.field,
        payload.dateOffset.days,
        payload.anchor,
      ])
    )
    .digest('hex')
  return `aev_date_${digest}`
}

export function dateOffsetRuleIsCurrent(
  rule: {
    id: string
    projectId: string | null
    teamId?: string | null
    dateOffset?: unknown
    updatedAt: bigint | number
  },
  payload: DateOffsetPayload,
  subjectType: string,
  now: number
) {
  const parsed = automationDateOffsetSchema.safeParse(rule.dateOffset)
  return (
    parsed.success &&
    rule.id === payload.ruleId &&
    Number(rule.updatedAt) === payload.ruleUpdatedAt &&
    (rule.projectId === null || rule.projectId === payload.projectId) &&
    (rule.teamId == null || rule.teamId === payload.teamId) &&
    parsed.data.field === payload.dateOffset.field &&
    parsed.data.days === payload.dateOffset.days &&
    dateOffsetSubject(parsed.data.field) === subjectType &&
    payload.scheduledAt ===
      computeDateOffsetTime(payload.anchor, parsed.data) &&
    payload.scheduledAt >= payload.ruleUpdatedAt &&
    payload.scheduledAt <= now
  )
}
