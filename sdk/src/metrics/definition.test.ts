import { describe, expect, it } from 'vitest'

import { defineMetric, type MetricDefinition } from './definition.js'

export const flow = {
  key: 'net-sales',
  name: 'Net sales',
  description: 'Sales after credits.',
  owner: 'billing',
  category: 'sales',
  scopes: ['organization'],
  unit: 'money',
  temporal: 'flow',
  dateField: 'issued-at',
  currencyMode: 'grouped',
  dimensions: [{ key: 'customer', label: 'Customer' }],
  granularities: ['day', 'week', 'month'],
  defaultPeriod: 'last-30-days',
  comparison: true,
  direction: 'up-is-good',
  permission: 'billing:invoices:read',
  inclusion: 'Includes issued invoices.',
} satisfies MetricDefinition

const snapshot = {
  ...flow,
  key: 'open-receivables',
  temporal: 'snapshot',
  dateField: null,
  defaultPeriod: null,
  granularities: [],
} satisfies MetricDefinition

const cohort = {
  ...flow,
  key: 'signup-retention',
  unit: 'percent',
  temporal: 'cohort',
  currencyMode: 'none',
  direction: 'neutral',
} satisfies MetricDefinition

describe('defineMetric', () => {
  it('accepts flow, snapshot and cohort definitions', () => {
    expect(defineMetric(flow)).toEqual(flow)
    expect(defineMetric(snapshot)).toEqual(snapshot)
    expect(defineMetric(cohort)).toEqual(cohort)
  })

  const rejects: Array<[string, Record<string, unknown>]> = [
    ['missing scopes', { scopes: undefined }],
    ['missing category', { category: undefined }],
    ['a non-kebab category', { category: 'Sales' }],
    ['a non-kebab key', { key: 'NetSales' }],
    ['a non-kebab owner', { owner: 'Billing' }],
    [
      'repeated dimension keys',
      {
        dimensions: [
          { key: 'customer', label: 'A' },
          { key: 'customer', label: 'B' },
        ],
      },
    ],
    [
      'a non-kebab dimension key',
      { dimensions: [{ key: 'Cust', label: 'A' }] },
    ],
    ['a flow without dateField', { dateField: null }],
    ['a flow without defaultPeriod', { defaultPeriod: null }],
    ['money that is not grouped', { currencyMode: 'none' }],
    ['a non-money unit that is grouped', { unit: 'count' }],
    ['an empty inclusion', { inclusion: '' }],
  ]
  it.each(rejects)('rejects %s', (_name, patch) =>
    expect(() =>
      defineMetric({ ...flow, ...patch } as MetricDefinition)
    ).toThrow()
  )

  const snapshotRejects: Array<[string, Record<string, unknown>]> = [
    ['a snapshot with dateField', { dateField: 'issued-at' }],
    ['a snapshot with defaultPeriod', { defaultPeriod: 'today' }],
    ['a snapshot with granularities', { granularities: ['day'] }],
  ]
  it.each(snapshotRejects)('rejects %s', (_name, patch) =>
    expect(() =>
      defineMetric({ ...snapshot, ...patch } as MetricDefinition)
    ).toThrow()
  )

  it('rejects a cohort without dateField', () =>
    expect(() => defineMetric({ ...cohort, dateField: null })).toThrow())

  it.each([
    { scopes: [] },
    { scopes: ['organization', 'organization'] },
  ] as const)(
    'rejects invalid scopes $scopes with the contract text',
    ({ scopes }) => {
      expect(() => defineMetric({ ...flow, scopes: [...scopes] })).toThrow(
        'Metric "net-sales" must declare at least one scope, without duplicates.'
      )
    }
  )

  it('accepts every Projects scope on a count metric', () => {
    const scopes = ['organization', 'project', 'goal', 'team', 'user'] as const
    expect(
      defineMetric({
        ...flow,
        unit: 'count',
        currencyMode: 'none',
        scopes: [...scopes],
      }).scopes
    ).toEqual(scopes)
  })

  it('accepts the platform scope on a count metric without an organization split', () => {
    expect(
      defineMetric({
        ...flow,
        unit: 'count',
        currencyMode: 'none',
        scopes: ['platform'],
        dimensions: [{ key: 'status', label: 'Status' }],
      }).scopes
    ).toEqual(['platform'])
  })

  it('accepts a grouped platform money metric and rejects duration/percent or organization splits at platform scope', () => {
    expect(
      defineMetric({ ...flow, unit: 'money', scopes: ['platform'] }).scopes
    ).toEqual(['platform'])
    expect(() =>
      defineMetric({
        ...flow,
        unit: 'duration',
        currencyMode: 'none',
        scopes: ['platform'],
      })
    ).toThrow('has a platform scope and must be a count or money aggregate')
    expect(() =>
      defineMetric({
        ...flow,
        unit: 'count',
        currencyMode: 'none',
        scopes: ['platform'],
        dimensions: [{ key: 'organization-name', label: 'Organization' }],
      })
    ).toThrow('must not break down by organization')
  })
})
