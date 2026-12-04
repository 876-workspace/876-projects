import { describe, expect, it } from 'vitest'

import { defineMetric } from './definition.js'
import { flow } from './definition.test.js'
import {
  metricQuerySchema,
  platformMetricQuerySchema,
  validateMetricRequest,
} from './query.js'

const flowMetric = defineMetric(flow)
const snapshotMetric = defineMetric({
  ...flow,
  key: 'open-receivables',
  temporal: 'snapshot',
  dateField: null,
  defaultPeriod: null,
  granularities: [],
  comparison: false,
})

describe('validateMetricRequest', () => {
  it('accepts a full valid request', () => {
    const request = {
      key: 'net-sales',
      window: { kind: 'period', period: 'last-30-days' },
      compare: 'previous-period',
      granularity: 'auto',
      breakdown: 'customer',
      limit: 5,
      filters: { customer: 'cus_1' },
    } as const
    expect(validateMetricRequest(flowMetric, request)).toEqual({
      data: request,
      error: null,
    })
  })
  it('accepts a custom period with a range', () =>
    expect(
      validateMetricRequest(flowMetric, {
        key: 'net-sales',
        window: { kind: 'period', period: 'custom', from: 1, to: 2 },
      }).error
    ).toBeNull())

  const cases: Array<
    [string, typeof flowMetric | typeof snapshotMetric, object]
  > = [
    [
      'a snapshot with a period window',
      snapshotMetric,
      { window: { kind: 'period', period: 'today' } },
    ],
    ['a flow with an as-of window', flowMetric, { window: { kind: 'as-of' } }],
    [
      'compare when comparison is false',
      snapshotMetric,
      { compare: 'previous-period' },
    ],
    ['a granularity not allowed', flowMetric, { granularity: 'hour' }],
    ['auto granularity on a snapshot', snapshotMetric, { granularity: 'auto' }],
    ['an unknown breakdown', flowMetric, { breakdown: 'country' }],
    ['an unknown filter', flowMetric, { filters: { country: 'JM' } }],
    [
      'from/to without custom',
      flowMetric,
      { window: { kind: 'period', period: 'today', from: 1, to: 2 } },
    ],
    [
      'custom without a range',
      flowMetric,
      { window: { kind: 'period', period: 'custom' } },
    ],
    ['a different key', flowMetric, { key: 'other' }],
  ]
  it.each(cases)('rejects %s', (_name, definition, patch) => {
    const result = validateMetricRequest(definition, {
      key: definition.key,
      ...patch,
    })
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('metrics/invalid-request')
  })
})

describe('metricQuerySchema', () => {
  const scope = { type: 'organization' } as const

  it('requires between 1 and 12 metrics', () => {
    expect(metricQuerySchema.safeParse({ scope, metrics: [] }).success).toBe(
      false
    )
    expect(
      metricQuerySchema.safeParse({
        scope,
        metrics: Array.from({ length: 13 }, () => ({ key: 'a' })),
      }).success
    ).toBe(false)
    expect(
      metricQuerySchema.safeParse({ scope, metrics: [{ key: 'a' }] }).success
    ).toBe(true)
  })

  it('requires a scope', () =>
    expect(
      metricQuerySchema.safeParse({ metrics: [{ key: 'a' }] }).success
    ).toBe(false))

  it.each(['project', 'goal', 'team', 'user'] as const)(
    'needs an id for a %s scope',
    (type) => {
      const metrics = [{ key: 'a' }]
      expect(
        metricQuerySchema.safeParse({ scope: { type }, metrics }).success
      ).toBe(false)
      expect(
        metricQuerySchema.safeParse({ scope: { type, id: 'x_1' }, metrics })
          .success
      ).toBe(true)
    }
  )

  it('rejects an id on the organization scope and unknown scope types', () => {
    const metrics = [{ key: 'a' }]
    expect(
      metricQuerySchema.safeParse({
        scope: { type: 'organization', id: 'org_1' },
        metrics,
      }).success
    ).toBe(false)
    expect(
      metricQuerySchema.safeParse({
        scope: { type: 'platform' },
        metrics,
      }).success
    ).toBe(false)
  })

  it('accepts only a valid IANA timezone', () => {
    const base = { scope, metrics: [{ key: 'a' }] }
    expect(
      metricQuerySchema.safeParse({ ...base, timezone: 'America/Jamaica' })
        .success
    ).toBe(true)
    expect(
      metricQuerySchema.safeParse({ ...base, timezone: 'Not/AZone' }).success
    ).toBe(false)
  })
})

describe('platformMetricQuerySchema', () => {
  const base = {
    scope: { type: 'platform' },
    metrics: [{ key: 'users-active' }],
  }

  it('accepts a platform scope with plain period requests', () => {
    expect(platformMetricQuerySchema.safeParse(base).success).toBe(true)
    expect(
      platformMetricQuerySchema.safeParse({
        ...base,
        timezone: 'UTC',
        metrics: [
          {
            key: 'users-active',
            window: { kind: 'period', period: 'last-7-days' },
            compare: 'previous-period',
          },
        ],
      }).success
    ).toBe(true)
  })

  it.each([
    ['a breakdown', { key: 'users-active', breakdown: 'organization' }],
    ['a filter', { key: 'users-active', filters: { a: 'b' } }],
    ['a series', { key: 'users-active', granularity: 'day' }],
  ])('refuses %s', (_name, metric) => {
    expect(
      platformMetricQuerySchema.safeParse({ ...base, metrics: [metric] })
        .success
    ).toBe(false)
  })

  it('refuses any other scope, and the organization query refuses platform', () => {
    expect(
      platformMetricQuerySchema.safeParse({
        ...base,
        scope: { type: 'organization' },
      }).success
    ).toBe(false)
    expect(metricQuerySchema.safeParse(base).success).toBe(false)
  })
})
