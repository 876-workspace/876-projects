import { z } from 'zod'

import { relativePeriodKeySchema } from '../metrics/periods.js'
import { metricScopeSchema } from '../metrics/query.js'
import {
  reportColumnSchema,
  reportDefinitionSchema,
  reportSortSchema,
} from './definition.js'
import { filterNodeSchema } from './query.js'

export const cellValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
])

export const reportResultSchema = z.strictObject({
  object: z.literal('report-result'),
  report: z.strictObject({
    key: z.string().min(1),
    name: z.string().min(1),
    generatedAt: z.number().int().nonnegative(),
  }),
  context: z.strictObject({
    scope: metricScopeSchema,
    timezone: z.string().min(1),
    period: z
      .strictObject({
        key: relativePeriodKeySchema,
        from: z.number().int().nonnegative(),
        to: z.number().int().positive(),
      })
      .nullable(),
    filters: filterNodeSchema.nullable(),
    group: z.array(z.string()),
    sort: z.array(reportSortSchema),
  }),
  columns: z.array(reportColumnSchema),
  rows: z.array(
    z.strictObject({ cells: z.record(z.string(), cellValueSchema) })
  ),
  /** One entry per currency; `currency` is `null` for non-money reports. */
  totals: z.array(
    z.strictObject({
      currency: z.string().nullable(),
      cells: z.record(z.string(), cellValueSchema),
    })
  ),
  /** A `column` warning says why that column or total is `null`. */
  warnings: z.array(
    z.strictObject({
      code: z.string().min(1),
      message: z.string().min(1),
      column: z.string().min(1).optional(),
    })
  ),
  /** Rows matching the query, across every page. */
  totalCount: z.number().int().nonnegative(),
  hasMore: z.boolean(),
  nextCursor: z.string().min(1).nullable(),
})

export const reportDefinitionListResponseSchema = z.object({
  object: z.literal('list'),
  data: z.array(reportDefinitionSchema),
})

export type CellValue = z.infer<typeof cellValueSchema>
export type ReportResult = z.infer<typeof reportResultSchema>
export type ReportRow = ReportResult['rows'][number]
export type ReportTotals = ReportResult['totals'][number]
export type ReportWarning = ReportResult['warnings'][number]
export type ReportDefinitionListResponse = z.infer<
  typeof reportDefinitionListResponseSchema
>
