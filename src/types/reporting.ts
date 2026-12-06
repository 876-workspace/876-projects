import type { CreateCapacityInput, UpdateCapacityInput } from '@876/projects'
import { z } from 'zod'

export type ReportPeriod = { from: number; to: number }
export const aiDeliveryBreakdownSchema = z.enum([
  'developer',
  'family',
  'model',
  'effort',
  'model-effort',
  'harness',
  'provider',
])
export type AiDeliveryBreakdown = z.infer<typeof aiDeliveryBreakdownSchema>

export type AiDeliveryReportQuery = ReportPeriod & {
  projectId?: string
  developer?: string
  family?: string
  model?: string
  effort?: string
}
export const aiDeliveryExportSchema = z.enum([
  'overview',
  'results',
  'orchestration',
  'retries',
  'usage/developer',
  'usage/family',
  'usage/family-root',
  'usage/model',
  'usage/effort',
  'usage/model-effort',
  'usage/provider',
  'usage/harness',
  'usage/route',
])
export type AiDeliveryExport = z.infer<typeof aiDeliveryExportSchema>
export const aiDeliveryProjectSchema = z.string().trim().min(1).max(200)
export const aiDeliveryFilterKeySchema = z.string().trim().min(1).max(200)
export const unixSecondsSchema = z.coerce.number().int().nonnegative()
export const aiDeliveryExportQuerySchema = z
  .strictObject({
    from: unixSecondsSchema,
    to: unixSecondsSchema,
    projectId: aiDeliveryProjectSchema.optional(),
    developer: aiDeliveryFilterKeySchema.optional(),
    family: aiDeliveryFilterKeySchema.optional(),
    model: aiDeliveryFilterKeySchema.optional(),
    effort: aiDeliveryFilterKeySchema.optional(),
  })
  .refine((query) => query.to > query.from)

export type CreateCapacityParams = CreateCapacityInput
export type UpdateCapacityParams = UpdateCapacityInput

export type CapacityRow = {
  id: string
  member: string
  minutesPerWeek: number
  effectiveFrom: number
  effectiveTo: number | null
}

export type CapacityMemberOption = { id: string; label: string }
