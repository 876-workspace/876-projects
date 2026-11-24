import { z } from 'zod'
import { createListSchema } from './list-schema.js'

export const EXECUTION_NOTICE_KINDS = [
  'child.connected',
  'child.unconfirmed',
  'child.exited',
  'child.lost',
  'child.report',
  'child.report-ready',
  'child.question',
  'scope.violation',
  'route.suspended',
  'route.restored',
  'policy.model-denied',
  'usage.budget-warning',
  'decision.blocked',
  'brief.changed',
] as const

export const executionNoticeKindSchema = z.enum(EXECUTION_NOTICE_KINDS)
export type ExecutionNoticeKind = z.infer<typeof executionNoticeKindSchema>

export const executionNoticeSchema = z.object({
  id: z.string(),
  tenantId: z.string().optional(),
  recipientExecutionId: z.string(),
  subjectExecutionId: z.string().nullable().optional(),
  kind: z.string(),
  summary: z.string().max(2000),
  payload: z.record(z.string(), z.unknown()).default({}),
  dedupeKey: z.string(),
  createdAt: z.number().int(),
  seenAt: z.number().int().nullable().optional(),
})

export type ExecutionNotice = z.infer<typeof executionNoticeSchema>

export const executionNoticeListSchema = createListSchema(executionNoticeSchema)
export type ExecutionNoticeList = z.infer<typeof executionNoticeListSchema>

export const listNoticesQuerySchema = z.object({
  unseen: z
    .union([
      z.literal('1'),
      z.literal('0'),
      z.literal('true'),
      z.literal('false'),
      z.coerce.number(),
      z.boolean(),
    ])
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})
export type ListNoticesQuery = z.infer<typeof listNoticesQuerySchema>

export const markNoticesSeenInputSchema = z.object({
  ids: z.array(z.string()).min(1),
})
export type MarkNoticesSeenInput = z.infer<typeof markNoticesSeenInputSchema>

export const markNoticesSeenResultSchema = z.object({
  seen: z.array(z.string()),
  count: z.number().int(),
})
export type MarkNoticesSeenResult = z.infer<typeof markNoticesSeenResultSchema>

/** Notices shown in one block; the rest are counted, not listed. */
export const MAX_DISPLAYED_NOTICES = 5

export function formatNoticeTime(
  timestampSeconds: number,
  nowMs: number = Date.now()
): string {
  const d = new Date(timestampSeconds * 1000)
  const nowDate = new Date(nowMs)
  const isToday =
    d.getUTCFullYear() === nowDate.getUTCFullYear() &&
    d.getUTCMonth() === nowDate.getUTCMonth() &&
    d.getUTCDate() === nowDate.getUTCDate()

  const hours = String(d.getUTCHours()).padStart(2, '0')
  const minutes = String(d.getUTCMinutes()).padStart(2, '0')
  const timePart = `${hours}:${minutes} UTC`
  if (isToday) {
    return timePart
  }
  const year = d.getUTCFullYear()
  const month = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day} ${timePart}`
}

export function formatNoticeLine(
  notice: ExecutionNotice,
  nowMs: number = Date.now()
): string {
  const time = formatNoticeTime(notice.createdAt, nowMs)
  return `- ${time} ${notice.summary}`
}

/**
 * The block MCP tool results and hook context carry (runtime-text §5).
 * `omitted` counts unseen notices the caller chose not to deliver (for
 * example non-terminal ones at Stop) that still belong in the "more" line.
 */
export function formatNoticeBlock(
  notices: ExecutionNotice[],
  nowMs: number = Date.now(),
  omitted = 0
): string {
  if (notices.length === 0) return ''
  const displayed = notices.slice(0, MAX_DISPLAYED_NOTICES)
  const remaining = notices.length - displayed.length + omitted
  const lines = [
    '876 notices:',
    ...displayed.map((n) => formatNoticeLine(n, nowMs)),
  ]
  if (remaining > 0) {
    lines.push(`(+${remaining} more: call projects_read resource delegation)`)
  }
  return lines.join('\n')
}
