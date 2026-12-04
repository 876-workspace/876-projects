import { z } from 'zod'

import { granularitySchema, relativePeriodKeySchema } from './periods.js'
import {
  metricDefinitionSchema,
  metricTemporalSchema,
  metricUnitSchema,
  type MetricDirection,
} from './definition.js'

const integerStringSchema = z.string().regex(/^-?\d+$/)
const timestampSchema = z.number().int().nonnegative()

export const metricResultWindowSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('period'),
    period: relativePeriodKeySchema,
    from: timestampSchema,
    to: timestampSchema,
    timezone: z.string().min(1),
  }),
  z.strictObject({
    kind: z.literal('as-of'),
    asOf: timestampSchema,
    timezone: z.string().min(1),
  }),
])

export const metricGroupSchema = z.strictObject({
  currency: z.string().min(1).nullable(),
  value: integerStringSchema,
  previous: integerStringSchema.nullable(),
  series: z
    .array(
      z.strictObject({
        start: timestampSchema,
        end: timestampSchema,
        value: integerStringSchema,
        previous: integerStringSchema.nullable(),
      })
    )
    .nullable(),
  breakdown: z
    .array(
      z.strictObject({
        key: z.string(),
        label: z.string(),
        value: integerStringSchema,
      })
    )
    .nullable(),
})

export const metricResultOkSchema = z.strictObject({
  object: z.literal('metric-result'),
  status: z.literal('ok'),
  key: z.string().min(1),
  unit: metricUnitSchema,
  temporal: metricTemporalSchema,
  window: metricResultWindowSchema,
  comparisonWindow: metricResultWindowSchema.nullable(),
  granularity: granularitySchema.nullable(),
  groups: z.array(metricGroupSchema).min(1),
  computedAt: timestampSchema,
  dataAsOf: timestampSchema,
})

export const metricResultUnavailableSchema = z.strictObject({
  object: z.literal('metric-result'),
  status: z.literal('unavailable'),
  key: z.string().min(1),
  error: z.strictObject({ code: z.string().min(1), message: z.string() }),
})

export const metricResultSchema = z.discriminatedUnion('status', [
  metricResultOkSchema,
  metricResultUnavailableSchema,
])

export const metricQueryResponseSchema = z.strictObject({
  object: z.literal('list'),
  data: z.array(metricResultSchema),
})

export const metricDefinitionListResponseSchema = z.strictObject({
  object: z.literal('list'),
  data: z.array(metricDefinitionSchema),
})

export type MetricDefinitionListResponse = z.infer<
  typeof metricDefinitionListResponseSchema
>
export type MetricResultWindow = z.infer<typeof metricResultWindowSchema>
export type MetricGroup = z.infer<typeof metricGroupSchema>
export type MetricResultOk = z.infer<typeof metricResultOkSchema>
export type MetricResultUnavailable = z.infer<
  typeof metricResultUnavailableSchema
>
export type MetricResult = z.infer<typeof metricResultSchema>
export type MetricQueryResponse = z.infer<typeof metricQueryResponseSchema>

/** Change from previous to value in basis points; null when previous is null or zero. BigInt math. */
export function metricChangeBasisPoints(
  value: string,
  previous: string | null
): number | null {
  if (previous === null) return null
  if (!integerStringSchema.safeParse(value).success) return null
  if (!integerStringSchema.safeParse(previous).success) return null
  const before = BigInt(previous)
  if (before === 0n) return null
  const magnitude = before < 0n ? -before : before

  // BigInt division truncates toward zero, which is the required rounding.
  return Number(((BigInt(value) - before) * 10_000n) / magnitude)
}

/** 'good' | 'bad' | 'neutral' for a change, using the definition's direction. */
export function metricChangeTone(
  direction: MetricDirection,
  changeBasisPoints: number | null
): 'good' | 'bad' | 'neutral' {
  if (direction === 'neutral') return 'neutral'
  if (changeBasisPoints === null || changeBasisPoints === 0) return 'neutral'
  const increased = changeBasisPoints > 0

  return increased === (direction === 'up-is-good') ? 'good' : 'bad'
}
