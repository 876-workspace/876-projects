import { z } from 'zod'

import { reportColumnSchema, reportSortSchema } from './definition.js'
import { filterNodeSchema } from './query.js'
import { relativePeriodKeySchema } from './periods.js'

export const cellValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
])

export const reportDrilldownSchema = z.union([
  z.strictObject({
    type: z.literal('report'),
    reportKey: z.string().min(1),
    queryPatch: z.record(z.string(), z.unknown()),
  }),
  z.strictObject({
    type: z.literal('resource'),
    resource: z.string().min(1),
    id: z.string().min(1),
  }),
])

export const reportResultSchema = z.strictObject({
  object: z.literal('report-result'),
  report: z.strictObject({
    key: z.string().min(1),
    version: z.number().int().positive(),
    name: z.string().min(1),
    generatedAt: z.number().int().nonnegative(),
  }),
  context: z.strictObject({
    timezone: z.string().min(1),
    period: z
      .strictObject({
        from: z.number().int().nonnegative(),
        to: z.number().int().positive(),
        key: relativePeriodKeySchema,
      })
      .optional(),
    asOf: z.number().int().positive().optional(),
    currencyMode: z.enum(['grouped', 'base', 'transaction', 'single']),
    filters: filterNodeSchema.nullable(),
    groupBy: z.array(z.string()).optional(),
    sort: z.array(reportSortSchema),
  }),
  columns: z.array(reportColumnSchema),
  rows: z.array(
    z.strictObject({
      cells: z.record(z.string(), cellValueSchema),
      drilldown: reportDrilldownSchema.optional(),
    })
  ),
  totals: z
    .array(
      z.strictObject({
        currency: z.string().min(1),
        cells: z.record(z.string(), cellValueSchema),
      })
    )
    .optional(),
  warnings: z
    .array(
      z.strictObject({ code: z.string().min(1), message: z.string().min(1) })
    )
    .optional(),
  hasMore: z.boolean(),
  nextCursor: z.string().min(1).optional(),
})

export type CellValue = z.infer<typeof cellValueSchema>
export type ReportDrilldown = z.infer<typeof reportDrilldownSchema>
export type ReportResult = z.infer<typeof reportResultSchema>
