import { z } from 'zod'

export const relativePeriodKeySchema = z.enum([
  'today',
  'yesterday',
  'this-week',
  'previous-week',
  'this-month',
  'previous-month',
  'this-quarter',
  'previous-quarter',
  'this-year',
  'previous-year',
  'year-to-date',
  'this-fiscal-year',
  'previous-fiscal-year',
  'last-24-hours',
  'last-7-days',
  'last-30-days',
  'last-90-days',
  'last-12-months',
  'custom',
])

export type RelativePeriodKey = z.infer<typeof relativePeriodKeySchema>
export type ReportPeriod = { from: number; to: number }

export const granularitySchema = z.enum(['hour', 'day', 'week', 'month'])
export type Granularity = z.infer<typeof granularitySchema>
