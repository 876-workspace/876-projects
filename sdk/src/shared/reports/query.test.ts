import { describe, expect, it } from 'vitest'

import { defineReport } from './definition.js'
import { parseReportQuery } from './query.js'

const definition = defineReport({
  key: 'sales-report',
  version: 1,
  name: 'Sales',
  description: 'Sales report.',
  category: 'sales',
  keywords: [],
  grain: 'customer',
  period: { kind: 'range', dateField: 'document-date', default: 'this-month' },
  currencyMode: 'grouped',
  columns: [
    {
      key: 'customer',
      label: 'Customer',
      type: 'string',
      align: 'left',
      defaultVisible: true,
      sortable: true,
      groupable: true,
    },
    {
      key: 'amount',
      label: 'Amount',
      type: 'money',
      align: 'right',
      defaultVisible: true,
      sortable: true,
      groupable: false,
    },
    {
      key: 'private-id',
      label: 'Private',
      type: 'id',
      align: 'left',
      defaultVisible: false,
      sortable: false,
      groupable: false,
    },
  ],
  filters: [
    {
      key: 'customer',
      label: 'Customer',
      type: 'string',
      operators: ['eq', 'contains', 'in'],
    },
  ],
  defaultSort: [{ field: 'amount', direction: 'desc' }],
  groupings: ['customer'],
  capabilities: {
    pin: true,
    customize: true,
    save: true,
    export: true,
    print: true,
    compare: false,
    group: true,
    chart: false,
  },
  inclusion: 'Includes issued records.',
})

const base = { period: { key: 'this-month' } }

describe('parseReportQuery', () => {
  it('parses a minimal query and applies the default sort', () =>
    expect(parseReportQuery(definition, base)).toEqual({
      data: { ...base, sort: [{ field: 'amount', direction: 'desc' }] },
      error: null,
    }))
  it('parses a full query', () =>
    expect(
      parseReportQuery(definition, {
        ...base,
        columns: ['customer'],
        filters: { field: 'customer', op: 'eq', value: 'Acme' },
        groupBy: ['customer'],
        sort: [{ field: 'customer', direction: 'asc' }],
        limit: 20,
        startingAfter: 'cursor',
      }).error
    ).toBeNull())
  it('accepts a valid custom period', () =>
    expect(
      parseReportQuery(definition, {
        period: { key: 'custom', from: 1, to: 2 },
      }).error
    ).toBeNull())
  it('rejects custom periods without from', () =>
    expect(
      parseReportQuery(definition, { period: { key: 'custom', to: 2 } }).error
        ?.param
    ).toBe('period'))
  it('rejects custom periods without to', () =>
    expect(
      parseReportQuery(definition, { period: { key: 'custom', from: 1 } }).error
        ?.param
    ).toBe('period'))
  it('rejects inverted custom periods', () =>
    expect(
      parseReportQuery(definition, {
        period: { key: 'custom', from: 2, to: 1 },
      }).data
    ).toBeNull())
  it('rejects a missing period', () =>
    expect(parseReportQuery(definition, {}).error?.code).toBe(
      'reports/invalid-query'
    ))
  it('rejects an unknown period key', () =>
    expect(
      parseReportQuery(definition, { period: { key: 'forever' } }).data
    ).toBeNull())
  it('rejects unknown top-level fields', () =>
    expect(
      parseReportQuery(definition, { ...base, sql: 'select *' }).data
    ).toBeNull())
  it('rejects an unknown selected column', () =>
    expect(
      parseReportQuery(definition, { ...base, columns: ['missing'] }).error
        ?.param
    ).toBe('columns'))
  it('rejects an unknown sort field', () =>
    expect(
      parseReportQuery(definition, {
        ...base,
        sort: [{ field: 'missing', direction: 'asc' }],
      }).error?.param
    ).toBe('sort'))
  it('rejects a non-sortable sort field', () =>
    expect(
      parseReportQuery(definition, {
        ...base,
        sort: [{ field: 'private-id', direction: 'asc' }],
      }).data
    ).toBeNull())
  it('rejects an unknown grouping field', () =>
    expect(
      parseReportQuery(definition, { ...base, groupBy: ['amount'] }).error
        ?.param
    ).toBe('groupBy'))
  it('rejects an unknown filter field', () =>
    expect(
      parseReportQuery(definition, {
        ...base,
        filters: { field: 'missing', op: 'eq', value: 'x' },
      }).error?.param
    ).toBe('filters'))
  it('rejects an operator not allowed by the filter', () =>
    expect(
      parseReportQuery(definition, {
        ...base,
        filters: { field: 'customer', op: 'gt', value: 'x' },
      }).data
    ).toBeNull())
  it('rejects an unrecognized operator', () =>
    expect(
      parseReportQuery(definition, {
        ...base,
        filters: { field: 'customer', op: 'sql', value: 'x' },
      }).data
    ).toBeNull())
  it('rejects empty boolean filter groups', () =>
    expect(
      parseReportQuery(definition, { ...base, filters: { and: [] } }).data
    ).toBeNull())
  it('rejects filters deeper than three levels', () =>
    expect(
      parseReportQuery(definition, {
        ...base,
        filters: {
          and: [
            { or: [{ and: [{ field: 'customer', op: 'eq', value: 'x' }] }] },
          ],
        },
      }).data
    ).toBeNull())
  it('accepts filters at three levels', () =>
    expect(
      parseReportQuery(definition, {
        ...base,
        filters: {
          and: [{ or: [{ field: 'customer', op: 'eq', value: 'x' }] }],
        },
      }).error
    ).toBeNull())
  it('rejects more than fifty filter nodes', () =>
    expect(
      parseReportQuery(definition, {
        ...base,
        filters: {
          and: Array.from({ length: 50 }, () => ({
            field: 'customer',
            op: 'eq',
            value: 'x',
          })),
        },
      }).data
    ).toBeNull())
  it('accepts a maximum limit of five hundred', () =>
    expect(
      parseReportQuery(definition, { ...base, limit: 500 }).error
    ).toBeNull())
  it('rejects a limit above five hundred', () =>
    expect(
      parseReportQuery(definition, { ...base, limit: 501 }).data
    ).toBeNull())
  it('rejects a zero limit', () =>
    expect(parseReportQuery(definition, { ...base, limit: 0 }).data).toBeNull())
  it('rejects an empty cursor', () =>
    expect(
      parseReportQuery(definition, { ...base, startingAfter: '' }).data
    ).toBeNull())

  const securityInputs = [
    '<script>alert(1)</script>',
    "' OR '1'='1",
    '../../etc/passwd',
    '__proto__',
    '\u0000',
    '\u202e',
    'a'.repeat(10_000),
  ] as const
  it.each(securityInputs)(
    'treats security corpus value %j as inert data',
    (value) => {
      const result = parseReportQuery(definition, {
        ...base,
        filters: { field: 'customer', op: 'eq', value },
      })
      expect(result.error).toBeNull()
      expect(result.data?.filters).toEqual({
        field: 'customer',
        op: 'eq',
        value,
      })
    }
  )
})
