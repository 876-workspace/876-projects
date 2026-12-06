import { z } from 'zod'

import {
  comparisonModeSchema,
  granularitySchema,
  relativePeriodKeySchema,
} from './periods.js'
import type { MetricDefinition } from './definition.js'

export const metricWindowSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('period'),
    period: relativePeriodKeySchema,
    from: z.number().int().optional(),
    to: z.number().int().optional(),
  }),
  z.object({ kind: z.literal('as-of'), asOf: z.number().int().optional() }),
])

export const metricRequestSchema = z.object({
  key: z.string().min(1),
  window: metricWindowSchema.optional(),
  compare: comparisonModeSchema.optional(),
  granularity: z.union([granularitySchema, z.literal('auto')]).optional(),
  breakdown: z.string().optional(),
  limit: z.number().int().min(1).max(50).optional(),
  filters: z.record(z.string(), z.string()).optional(),
})

export const metricScopeSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('organization') }),
  z.strictObject({
    type: z.enum(['project', 'goal', 'team', 'user']),
    id: z.string().trim().min(1),
  }),
])

function isTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })
    return true
  } catch {
    return false
  }
}

export const metricQuerySchema = z.strictObject({
  scope: metricScopeSchema,
  /** An IANA timezone for periods and series buckets; defaults to UTC. */
  timezone: z
    .string()
    .min(1)
    .refine(isTimezone, 'The timezone is not a valid IANA timezone.')
    .optional(),
  metrics: z.array(metricRequestSchema).min(1).max(12),
})

/**
 * A platform query aggregates across every organization. It takes no filters or
 * time series, and never breaks down by organization (D14).
 */
export const platformMetricQuerySchema = z.strictObject({
  scope: z.strictObject({ type: z.literal('platform') }),
  timezone: metricQuerySchema.shape.timezone,
  metrics: z
    .array(
      metricRequestSchema
        .omit({
          filters: true,
          granularity: true,
        })
        .extend({
          breakdown: z
            .string()
            .min(1)
            .refine(
              (value) => !/organi[sz]ation/i.test(value),
              'Platform metrics must not break down by organization.'
            )
            .optional(),
        })
        .strict()
    )
    .min(1)
    .max(12),
})

export type MetricScope = z.infer<typeof metricScopeSchema>
export type MetricWindowRequest = z.infer<typeof metricWindowSchema>
export type MetricRequest = z.infer<typeof metricRequestSchema>
export type MetricQuery = z.infer<typeof metricQuerySchema>
export type PlatformMetricQuery = z.infer<typeof platformMetricQuerySchema>
export type MetricRequestError = { code: string; message: string }
export type MetricRequestResult =
  | { data: MetricRequest; error: null }
  | { data: null; error: MetricRequestError }

function invalid(message: string): MetricRequestResult {
  return { data: null, error: { code: 'metrics/invalid-request', message } }
}

/** Validates one request against its definition; returns a typed error instead of throwing. */
export function validateMetricRequest(
  definition: MetricDefinition,
  request: MetricRequest
): MetricRequestResult {
  const parsed = metricRequestSchema.safeParse(request)
  if (!parsed.success)
    return invalid(
      parsed.error.issues[0]?.message ?? 'The metric request is invalid.'
    )
  const data = parsed.data
  const name = `Metric "${definition.key}"`

  if (data.key !== definition.key)
    return invalid(`Request key "${data.key}" does not match ${name}.`)

  const window = data.window
  if (window) {
    if (definition.temporal === 'snapshot' && window.kind === 'period')
      return invalid(`${name} is a snapshot and takes an as-of window.`)
    if (definition.temporal !== 'snapshot' && window.kind === 'as-of')
      return invalid(
        `${name} is a ${definition.temporal} and takes a period window.`
      )
    if (window.kind === 'period') {
      const hasRange = window.from !== undefined || window.to !== undefined
      if (window.period !== 'custom' && hasRange)
        return invalid('The from and to values need the custom period.')
      if (
        window.period === 'custom' &&
        (window.from === undefined ||
          window.to === undefined ||
          window.from >= window.to)
      )
        return invalid('Custom periods require a valid from and to range.')
    }
  }

  if (data.compare !== undefined && !definition.comparison)
    return invalid(`${name} does not support comparison.`)

  if (data.granularity !== undefined) {
    if (definition.granularities.length === 0)
      return invalid(`${name} does not support a series.`)
    if (
      data.granularity !== 'auto' &&
      !definition.granularities.includes(data.granularity)
    )
      return invalid(
        `Granularity "${data.granularity}" is not allowed for ${name}.`
      )
  }

  const dimensions = new Set(
    definition.dimensions.map((dimension) => dimension.key)
  )
  if (data.breakdown !== undefined && !dimensions.has(data.breakdown))
    return invalid(`Unknown breakdown "${data.breakdown}" for ${name}.`)
  for (const key of Object.keys(data.filters ?? {}))
    if (!dimensions.has(key))
      return invalid(`Unknown filter "${key}" for ${name}.`)

  return { data, error: null }
}
