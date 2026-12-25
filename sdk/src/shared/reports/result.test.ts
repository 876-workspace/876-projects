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
