import { z } from 'zod'
import { sanitizeActivityText } from './agent-activity.js'
import { createListSchema } from './list-schema.js'

export const ROUTE_HEALTH_STATUSES = ['suspended', 'healthy'] as const
export const routeHealthStatusSchema = z.enum(ROUTE_HEALTH_STATUSES)
export type RouteHealthStatus = z.infer<typeof routeHealthStatusSchema>

export const ROUTE_HEALTH_REASONS = [
  'quota',
  'auth',
  'invalid-model',
  'startup',
] as const
export const routeHealthReasonSchema = z.enum(ROUTE_HEALTH_REASONS)
export type RouteHealthReason = z.infer<typeof routeHealthReasonSchema>

export const ROUTE_HEALTH_DETAIL_MAX_CHARS = 300

export interface RouteHealthScope {
  harnessKey: string
  accountRef?: string | null
  model?: string | null
  /** The quota bucket a suspension covers; every model in it is suspended together. */
  bucket?: string | null
}

function normalizeScopePart(value: string | null | undefined): string {
  const trimmed = value?.trim()
  return trimmed && trimmed !== '*' ? trimmed : '*'
}

export function buildRouteHealthScopeKey(scope: RouteHealthScope): string {
  const harness = scope.harnessKey.trim()
  if (!harness || harness.includes('|')) {
    throw new Error('Route health scope requires a valid harnessKey.')
  }
  const accountRef = normalizeScopePart(scope.accountRef)
  const model = normalizeScopePart(scope.model)
  const bucket = normalizeScopePart(scope.bucket)
  if (accountRef.includes('|') || model.includes('|') || bucket.includes('|')) {
    throw new Error('Route health scope parts must not contain "|".')
  }
  return bucket === '*'
    ? `${harness}|${accountRef}|${model}`
    : `${harness}|${accountRef}|${model}|${bucket}`
}

export function sanitizeRouteHealthDetail(
  detail: string | null | undefined
): string | null {
  if (detail === null || detail === undefined) return null
  return sanitizeActivityText(detail, ROUTE_HEALTH_DETAIL_MAX_CHARS)
}

export const agentRouteHealthSchema = z.object({
  id: z.string(),
  tenantId: z.string().optional(),
  scopeKey: z.string(),
  harnessKey: z.string(),
  accountRef: z.string().nullable(),
  model: z.string().nullable(),
  bucket: z.string().nullable(),
  status: routeHealthStatusSchema,
  reason: routeHealthReasonSchema.nullable(),
  resetAt: z.number().int().nullable(),
  detail: z.string().nullable(),
  observedAt: z.number().int(),
  observedByExecutionId: z.string().nullable(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})
export type AgentRouteHealth = z.infer<typeof agentRouteHealthSchema>

export const agentRouteHealthListSchema = createListSchema(
  agentRouteHealthSchema
)
export type AgentRouteHealthList = z.infer<typeof agentRouteHealthListSchema>

export const upsertRouteHealthInputSchema = z
  .strictObject({
    harnessKey: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .refine((v) => !v.includes('|'), 'harnessKey must not contain "|".'),
    accountRef: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .refine((v) => !v.includes('|'), 'accountRef must not contain "|".')
      .nullable()
      .optional(),
    model: z.string().trim().min(1).max(200).nullable().optional(),
    bucket: z.string().trim().min(1).max(100).nullable().optional(),
    status: routeHealthStatusSchema,
    reason: routeHealthReasonSchema.nullable().optional(),
    resetAt: z.number().int().nonnegative().nullable().optional(),
    detail: z.string().max(4000).nullable().optional(),
    observedAt: z.number().int().nonnegative().optional(),
    observedByExecutionId: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .nullable()
      .optional(),
  })
  .refine((data) => data.status !== 'suspended' || Boolean(data.reason), {
    message: 'reason is required when status is suspended.',
    path: ['reason'],
  })

export type UpsertRouteHealthInput = z.input<
  typeof upsertRouteHealthInputSchema
>

export const listRouteHealthQuerySchema = z.strictObject({
  active: z
    .union([z.boolean(), z.enum(['1', '0', 'true', 'false'])])
    .transform((val) => val === true || val === '1' || val === 'true')
    .optional(),
  harness: z.string().trim().min(1).max(100).optional(),
})
export type ListRouteHealthQuery = z.input<typeof listRouteHealthQuerySchema>
