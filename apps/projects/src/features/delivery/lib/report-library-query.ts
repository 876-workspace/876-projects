import { z } from 'zod'
import {
  executionReportKindSchema,
  executionReportStatusSchema,
  executionRoleSchema,
  reportOutcomeSchema,
} from '@876/projects/contracts'

export const reportLibraryQuerySchema = z
  .object({
    q: z.string().trim().max(300).optional(),
    projectId: z.string().trim().max(200).optional(),
    modelKey: z.string().trim().max(200).optional(),
    modelProviderKey: z.string().trim().max(200).optional(),
    routeKey: z.string().trim().max(200).optional(),
    harnessKey: z.string().trim().max(200).optional(),
    role: executionRoleSchema.optional(),
    kind: executionReportKindSchema.optional(),
    status: executionReportStatusSchema.optional(),
    outcome: reportOutcomeSchema.optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    startingAfter: z.string().max(200).optional(),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to, {
    message: 'Start date must precede end date',
  })

export function resolveReportLibraryQuery(
  raw: Record<string, string | string[] | undefined>
) {
  const cleaned = Object.fromEntries(
    Object.entries(raw).filter(
      ([, value]) =>
        value !== undefined &&
        (typeof value !== 'string' || value.trim() !== '')
    )
  )
  const result = reportLibraryQuerySchema.safeParse(cleaned)
  if (!result.success) return result
  const { from, to, ...filters } = result.data
  return {
    success: true as const,
    data: {
      ...filters,
      submittedFrom: from ? Date.parse(`${from}T00:00:00Z`) / 1000 : undefined,
      submittedTo: to ? Date.parse(`${to}T23:59:59Z`) / 1000 : undefined,
      limit: 50,
    },
  }
}

export function reportLibraryHref(
  raw: Record<string, string | string[] | undefined>,
  cursor?: string
) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(raw)) {
    if (key !== 'startingAfter' && typeof value === 'string' && value)
      params.set(key, value)
  }
  if (cursor) params.set('startingAfter', cursor)
  return `/reports/delivery${params.size ? `?${params}` : ''}`
}
