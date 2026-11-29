import {
  reportPinCreateParamsSchema,
  reportPinDeleteParamsSchema,
  reportPinSchema,
} from '../../reports/pins.js'
import { reportQuerySchema } from '../../reports/query.js'
import { reportCatalogEntrySchema } from '../../reports/registry.js'
import { reportResultSchema } from '../../reports/result.js'
import {
  savedReportCreateParamsSchema,
  savedReportSchema,
  savedReportUpdateParamsSchema,
} from '../../reports/saved.js'
import { z } from 'zod'

export const ReportCatalogSchema = z.strictObject({
  object: z.literal('list'),
  data: z.array(reportCatalogEntrySchema),
  hasMore: z.literal(false),
  url: z.string(),
  totalCount: z.number().int(),
})

export const SavedReportListSchema = z.strictObject({
  object: z.literal('list'),
  data: z.array(savedReportSchema),
  hasMore: z.literal(false),
  url: z.string(),
  totalCount: z.number().int(),
})

export const ReportPinListSchema = z.strictObject({
  object: z.literal('list'),
  data: z.array(reportPinSchema),
  hasMore: z.literal(false),
  url: z.string(),
  totalCount: z.number().int(),
})

export const SavedReportDeletedSchema = z.strictObject({
  object: z.literal('saved-report'),
  id: z.string().min(1),
  deleted: z.literal(true),
})

export const ReportPinDeletedSchema = z.strictObject({
  object: z.literal('report-pin'),
  refType: z.enum(['system', 'saved']),
  ref: z.string().min(1),
  deleted: z.literal(true),
})

export {
  reportPinCreateParamsSchema as ReportPinCreateParamsSchema,
  reportPinDeleteParamsSchema as ReportPinDeleteParamsSchema,
  reportPinSchema as ReportPinSchema,
  reportQuerySchema as ReportQuerySchema,
  reportResultSchema as ReportResultSchema,
  savedReportCreateParamsSchema as SavedReportCreateParamsSchema,
  savedReportSchema as SavedReportSchema,
  savedReportUpdateParamsSchema as SavedReportUpdateParamsSchema,
}

export type {
  ReportPin as ReportPinShape,
  ReportPinCreateParams,
  ReportPinDeleteParams,
} from '../../reports/pins.js'
export type { ReportQuery } from '../../reports/query.js'
export type { ReportCatalogEntry } from '../../reports/registry.js'
export type { ReportResult } from '../../reports/result.js'
export type {
  SavedReport as SavedReportShape,
  SavedReportCreateParams,
  SavedReportUpdateParams,
} from '../../reports/saved.js'
export type SavedReportList = z.infer<typeof SavedReportListSchema>
export type ReportPinList = z.infer<typeof ReportPinListSchema>
export type SavedReportDeleted = z.infer<typeof SavedReportDeletedSchema>
export type ReportPinDeleted = z.infer<typeof ReportPinDeletedSchema>
