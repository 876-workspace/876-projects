import {
  INITIATIVE_DATE_PRECISIONS,
  INITIATIVE_PRIORITIES,
  INITIATIVE_STATUSES,
} from '@876/projects/contracts'
import { z } from 'zod'

/**
 * The editable Initiative fields. Only a name is ever required, and health is
 * absent on purpose: it changes by publishing an Update, never by an edit.
 */
export const initiativeFieldsSchema = z.strictObject({
  name: z.string().trim().min(1).max(200).optional(),
  summary: z.string().trim().max(500).nullable().optional(),
  description: z.string().max(20_000).nullable().optional(),
  status: z.enum(INITIATIVE_STATUSES).optional(),
  priority: z.enum(INITIATIVE_PRIORITIES).optional(),
  ownerUserId: z.string().min(1).nullable().optional(),
  leadTeamId: z.string().min(1).nullable().optional(),
  startDate: z.number().int().nullable().optional(),
  targetDate: z.number().int().nullable().optional(),
  startDatePrecision: z.enum(INITIATIVE_DATE_PRECISIONS).optional(),
  targetDatePrecision: z.enum(INITIATIVE_DATE_PRECISIONS).optional(),
})
export type InitiativeFields = z.infer<typeof initiativeFieldsSchema>

/** Browser `<input type="date">` value to unix seconds at UTC midnight. */
export function dateInputToSeconds(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const millis = Date.parse(`${value}T00:00:00Z`)
  return Number.isNaN(millis) ? null : Math.floor(millis / 1000)
}

export function secondsToDateInput(seconds: number | null): string {
  return seconds === null
    ? ''
    : new Date(seconds * 1000).toISOString().slice(0, 10)
}
