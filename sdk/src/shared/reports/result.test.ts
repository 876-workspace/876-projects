import { describe, expect, it } from 'vitest'
import { reportResultSchema } from './result.js'

function valid() {
  return {
    object: 'report-result',
    report: { key: 'sales', version: 1, name: 'Sales', generatedAt: 1 },
    context: {
      timezone: 'America/Jamaica',
      period: { from: 1, to: 2, key: 'custom' },
      currencyMode: 'grouped',
      filters: null,
      groupBy: [],
      sort: [],
    },
    columns: [
      {
        key: 'amount',
        label: 'Amount',
        type: 'money',
        align: 'right',
        defaultVisible: true,
        sortable: true,
        groupable: false,
      },
    ],
    rows: [
      {
        cells: { amount: '100' },
        drilldown: { type: 'resource', resource: 'customer', id: 'cus_1' },
      },
    ],
    totals: [{ currency: 'JMD', cells: { amount: '100' } }],
    hasMore: false,
  }
}

describe('reportResultSchema', () => {
  it('parses a complete report result', () =>
    expect(reportResultSchema.parse(valid())).toEqual(valid()))
  it('parses report drilldowns', () =>
    expect(
      reportResultSchema.parse({
        ...valid(),
        rows: [
          {
            cells: {},
            drilldown: {
              type: 'report',
              reportKey: 'detail',
              queryPatch: { id: '1' },
            },
          },
        ],
      }).rows[0]?.drilldown?.type
    ).toBe('report'))
  it('accepts every cell primitive', () =>
    expect(
      reportResultSchema.parse({
        ...valid(),
        rows: [{ cells: { a: 'x', b: 1, c: true, d: null } }],
      }).rows[0]?.cells
    ).toEqual({ a: 'x', b: 1, c: true, d: null }))
  it('rejects numeric generatedAt strings', () =>
    expect(() =>
      reportResultSchema.parse({
        ...valid(),
        report: { ...valid().report, generatedAt: '1' },
      })
    ).toThrow())
  it('rejects money objects as cells', () =>
    expect(() =>
      reportResultSchema.parse({
        ...valid(),
        rows: [{ cells: { amount: { value: 1 } } }],
      })
    ).toThrow())
  it('rejects unknown top-level fields', () =>
    expect(() =>
      reportResultSchema.parse({ ...valid(), extra: true })
    ).toThrow())
})
