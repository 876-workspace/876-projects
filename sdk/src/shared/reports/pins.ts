import { z } from 'zod'

export const reportPinRefTypeSchema = z.enum(['system', 'saved'])

export const reportPinSchema = z.strictObject({
  object: z.literal('report-pin'),
  refType: reportPinRefTypeSchema,
  ref: z.string().min(1),
  createdAt: z.number().int().nonnegative(),
})

export type ReportPin = z.infer<typeof reportPinSchema>

export const reportPinCreateParamsSchema = z.strictObject({
  refType: reportPinRefTypeSchema,
  ref: z.string().min(1),
})

export type ReportPinCreateParams = z.infer<typeof reportPinCreateParamsSchema>

export const reportPinDeleteParamsSchema = z.strictObject({
  refType: reportPinRefTypeSchema,
  ref: z.string().min(1),
})

export type ReportPinDeleteParams = z.infer<typeof reportPinDeleteParamsSchema>

/**
 * The standard report route paths every executing service exposes.
 *
 * Services, SDKs, and hosts build URLs from these rather than restating
 * paths, so a future app (Couriers, CRM, …) reuses the same surface.
 * `key`/`id` segments are already-encoded path fragments.
 */
export const REPORT_ROUTES = {
  catalog: '/reports/catalog',
  run: (key: string) => `/reports/${key}/run`,
  pins: '/reports/pins',
  saved: '/reports/saved',
  savedItem: (id: string) => `/reports/saved/${id}`,
  savedRun: (id: string) => `/reports/saved/${id}/run`,
} as const

export type ReportRouteKey = keyof typeof REPORT_ROUTES
