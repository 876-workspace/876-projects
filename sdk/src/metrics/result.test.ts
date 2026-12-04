import { describe, expect, it } from 'vitest'

import {
  metricChangeBasisPoints,
  metricChangeTone,
  metricQueryResponseSchema,
  metricResultSchema,
} from './result.js'

const window = {
  kind: 'period',
  period: 'last-30-days',
  from: 1,
  to: 2,
  timezone: 'America/Jamaica',
} as const

const ok = {
  object: 'metric-result',
  status: 'ok',
  key: 'net-sales',
  unit: 'money',
  temporal: 'flow',
  window,
  comparisonWindow: null,
  granularity: null,
  groups: [
    {
      currency: 'JMD',
      value: '1500',
      previous: null,
      series: null,
      breakdown: null,
    },
    {
      currency: 'USD',
      value: '-20',
      previous: '10',
      series: null,
      breakdown: null,
    },
  ],
  computedAt: 10,
  dataAsOf: 9,
}
const unavailable = {
  object: 'metric-result',
  status: 'unavailable',
  key: 'net-sales',
  error: { code: 'metrics/upstream-unavailable', message: 'Billing is down.' },
}

describe('metricResultSchema', () => {
  it('parses an ok money result with two currencies', () =>
    expect(metricResultSchema.parse(ok)).toEqual(ok))
  it('parses an unavailable result', () =>
    expect(metricResultSchema.parse(unavailable)).toEqual(unavailable))
  it('rejects non-integer values', () =>
    expect(
      metricResultSchema.safeParse({
        ...ok,
        groups: [{ ...ok.groups[0], value: '1.5' }],
      }).success
    ).toBe(false))
  it('rejects an ok result without groups', () =>
    expect(metricResultSchema.safeParse({ ...ok, groups: [] }).success).toBe(
      false
    ))
  it('parses a list response', () =>
    expect(
      metricQueryResponseSchema.safeParse({
        object: 'list',
        data: [ok, unavailable],
      }).success
    ).toBe(true))
})

describe('metricChangeBasisPoints', () => {
  it('computes growth', () =>
    expect(metricChangeBasisPoints('150', '100')).toBe(5000))
  it('computes decline', () =>
    expect(metricChangeBasisPoints('50', '100')).toBe(-5000))
  it('rounds toward zero', () => {
    expect(metricChangeBasisPoints('10001', '10000')).toBe(1)
    expect(metricChangeBasisPoints('1', '3')).toBe(-6666)
    expect(metricChangeBasisPoints('4', '3')).toBe(3333)
  })
  it('returns null for zero or null previous', () => {
    expect(metricChangeBasisPoints('5', '0')).toBeNull()
    expect(metricChangeBasisPoints('5', null)).toBeNull()
  })
  it('handles a negative previous', () =>
    expect(metricChangeBasisPoints('-50', '-100')).toBe(5000))
  it('works past the safe integer range', () => {
    expect(
      metricChangeBasisPoints('18014398509481984000', '9007199254740992000')
    ).toBe(10000)
    expect(
      metricChangeBasisPoints('9007199254740993001', '9007199254740993000')
    ).toBe(0)
  })
})

describe('metricChangeTone', () => {
  it('follows the direction', () => {
    expect(metricChangeTone('up-is-good', 100)).toBe('good')
    expect(metricChangeTone('up-is-good', -100)).toBe('bad')
    expect(metricChangeTone('down-is-good', 100)).toBe('bad')
    expect(metricChangeTone('down-is-good', -100)).toBe('good')
  })
  it('is neutral for neutral, zero and null', () => {
    expect(metricChangeTone('neutral', 100)).toBe('neutral')
    expect(metricChangeTone('up-is-good', 0)).toBe('neutral')
    expect(metricChangeTone('up-is-good', null)).toBe('neutral')
  })
})
