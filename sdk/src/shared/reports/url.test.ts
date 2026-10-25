import { describe, expect, it } from 'vitest'

import { defineReport } from './definition.js'
import {
  buildReportSearchParams,
  decodeReportQuery,
  encodeReportQuery,
  parseReportSearchParams,
} from './url.js'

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
    { key: 'customer', label: 'Customer', type: 'string', align: 'left', defaultVisible: true, sortable: true, groupable: true },
    { key: 'amount', label: 'Amount', type: 'money', align: 'right', defaultVisible: true, sortable: true, groupable: false },
  ],
  filters: [{ key: 'customer', label: 'Customer', type: 'string', operators: ['eq', 'contains'] }],
  defaultSort: [{ field: 'amount', direction: 'desc' }],
  groupings: ['customer'],
  capabilities: { pin: true, customize: true, save: true, export: true, print: true, compare: false, group: false, chart: false },
  inclusion: 'Includes everything.',
})

describe('encode/decodeReportQuery', () => {
  it('round-trips columns, filters, groupBy, and sort', () => {
    const patch = {
      columns: ['customer', 'amount'],
      filters: { field: 'customer', op: 'eq' as const, value: 'Acme' },
      groupBy: ['customer'],
      sort: [{ field: 'amount' as const, direction: 'desc' as const }],
    }
    const q = encodeReportQuery(patch)
    expect(q.length).toBeGreaterThan(0)
    expect(decodeReportQuery(q, definition)).toEqual({ value: patch, notice: null })
  })

  it('encodes an untyped patch record, dropping unknown keys', () => {
    const patch: Record<string, unknown> = {
      columns: ['customer'],
      evil: 1,
    }
    const q = encodeReportQuery(patch)
    expect(q.length).toBeGreaterThan(0)
    expect(decodeReportQuery(q, definition)).toEqual({
      value: { columns: ['customer'] },
      notice: null,
    })
  })

  it('encodes an invalid patch as an empty string instead of throwing', () => {
    expect(encodeReportQuery({ columns: 'nope' })).toBe('')
  })

  it('encodes an empty patch as an empty string', () => {
    expect(encodeReportQuery({})).toBe('')
    expect(decodeReportQuery('', definition)).toEqual({ value: {}, notice: null })
    expect(decodeReportQuery(null, definition)).toEqual({ value: {}, notice: null })
  })

  it('rejects an unknown top-level key with a notice', () => {
    const bad = btoa(JSON.stringify({ columns: ['customer'], evil: 1 }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '')
    const { value, notice } = decodeReportQuery(bad, definition)
    expect(value).toEqual({})
    expect(notice).toMatch(/invalid/i)
  })

  it('rejects an unknown column with a notice naming the problem', () => {
    const q = encodeReportQuery({ columns: ['nope'] })
    const { value, notice } = decodeReportQuery(q, definition)
    expect(value).toEqual({})
    expect(notice).toMatch(/Unknown report column/)
  })

  it('rejects garbage with a notice instead of throwing', () => {
    const { value, notice } = decodeReportQuery('!!!not-base64!!!', definition)
    expect(value).toEqual({})
    expect(notice).toMatch(/invalid/i)
  })

  it('rejects an oversized q with a notice', () => {
    const { value, notice } = decodeReportQuery('a'.repeat(9000), definition)
    expect(value).toEqual({})
    expect(notice).toMatch(/too large/i)
  })

  it('round-trips unicode filter values', () => {
    const patch = { filters: { field: 'customer', op: 'contains' as const, value: 'Caf\u00e9' } }
    const q = encodeReportQuery(patch)
    expect(decodeReportQuery(q, definition).value).toEqual(patch)
  })
})

describe('parseReportSearchParams', () => {
  it('parses period params with defaults preserved on invalid period', () => {
    const params = new URLSearchParams(buildReportSearchParams({ periodKey: 'this-month' }))
    const { query, notice } = parseReportSearchParams(params, definition)
    expect(query.period.key).toBe('this-month')
    expect(notice).toBeNull()
  })

  it('falls back to the default period with a notice on garbage', () => {
    const { query, notice } = parseReportSearchParams(
      new URLSearchParams('period=bogus'),
      definition
    )
    expect(query.period.key).toBe('this-month')
    expect(notice).toMatch(/invalid/i)
  })

  it('parses a custom range from from/to params', () => {
    const params = new URLSearchParams(
      buildReportSearchParams({ periodKey: 'custom', from: 100, to: 200 })
    )
    const { query } = parseReportSearchParams(params, definition)
    expect(query.period).toMatchObject({ key: 'custom', from: 100, to: 200 })
  })
})
