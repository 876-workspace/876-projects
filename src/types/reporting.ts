import type {
  CreateCapacityInput,
  UpdateCapacityInput,
  GetWorkReportQuery,
} from '@876/projects'
import { z } from 'zod'

export type ReportPeriod = { from: number; to: number }
export type AiDeliveryReportQuery = Pick<
  GetWorkReportQuery,
  'from' | 'to' | 'projectId'
>
export const aiDeliveryExportSchema = z.enum([
  'overview',
  'results',
  'orchestration',
  'retries',
  'usage/model',
  'usage/provider',
  'usage/harness',
  'usage/route',
])
export type AiDeliveryExport = z.infer<typeof aiDeliveryExportSchema>
export const aiDeliveryProjectSchema = z.string().trim().min(1).max(200)
export const unixSecondsSchema = z.coerce.number().int().nonnegative()
export const aiDeliveryExportQuerySchema = z
  .strictObject({
    from: unixSecondsSchema,
    to: unixSecondsSchema,
    projectId: aiDeliveryProjectSchema.optional(),
  })
  .refine((query) => query.to > query.from)

export const reportFormatSchema = z.enum(['json', 'csv'])
export const timeReportGroupSchema = z.enum(['project', 'user', 'issue'])

export const REPORT_GROUPS = ['project', 'user', 'issue'] as const

export type ReportGroup = (typeof REPORT_GROUPS)[number]

export const REPORT_SLUGS = [
  'work',
  'health',
  'time',
  'budget-variance',
  'workload',
  'delivery',
] as const

export type ReportSlug = (typeof REPORT_SLUGS)[number]

export const REPORT_LINKS = [
  { key: 'work', label: 'Work', href: '/reports/work' },
  { key: 'time', label: 'Time', href: '/reports/time' },
  {
    key: 'budget-variance',
    label: 'Budget variance',
    href: '/reports/budget-variance',
  },
  { key: 'workload', label: 'Workload', href: '/reports/workload' },
  { key: 'delivery', label: 'Delivery', href: '/reports/delivery' },
  { key: 'ai-delivery', label: 'AI Delivery', href: '/reports/ai-delivery' },
  { key: 'deployed', label: "What's deployed", href: '/reports/deployed' },
] as const

export type ReportKey = (typeof REPORT_LINKS)[number]['key']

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
