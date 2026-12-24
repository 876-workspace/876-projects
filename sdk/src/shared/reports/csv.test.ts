import { describe, expect, it } from 'vitest'

import { toCsv } from './csv.js'
import type { ReportResult } from './result.js'

function result(overrides: Partial<ReportResult> = {}): ReportResult {
  return {
    object: 'report-result',
    report: { key: 'sales', version: 1, name: 'Sales', generatedAt: 1 },
    context: {
      timezone: 'America/Jamaica',
      currencyMode: 'grouped',
      filters: null,
      sort: [],
    },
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
        key: 'currency',
        label: 'Currency',
        type: 'enum',
        align: 'left',
        defaultVisible: true,
        sortable: true,
        groupable: true,
      },
    ],
    rows: [],
    hasMore: false,
    ...overrides,
  } as ReportResult
}

describe('toCsv', () => {
  it('writes the header from column labels', () => {
    expect(toCsv(result())).toBe('Customer,Amount,Currency\r\n')
  })

  it('writes money as the raw decimal string', () => {
    const csv = toCsv(
      result({
        rows: [
          { cells: { customer: 'Acme', amount: '1099.50', currency: 'JMD' } },
        ],
      })
    )
    expect(csv).toContain('Acme,1099.50,JMD')
  })

  it('writes an empty string for null cells', () => {
    const csv = toCsv(
      result({
        rows: [{ cells: { customer: null, amount: '10', currency: 'USD' } }],
      })
    )
    expect(csv).toContain(',10,USD')
  })

  it('writes booleans as true/false', () => {
    const r = result({
      columns: [
        {
          key: 'paid',
          label: 'Paid',
          type: 'boolean',
          align: 'left',
          defaultVisible: true,
          sortable: false,
          groupable: false,
        },
      ],
      rows: [{ cells: { paid: true } }, { cells: { paid: false } }],
    })
    expect(toCsv(r)).toContain('true\r\nfalse')
  })

  it('writes numbers without guards', () => {
    const r = result({
      columns: [
        {
          key: 'count',
          label: 'Count',
          type: 'number',
          align: 'right',
          defaultVisible: true,
          sortable: true,
          groupable: false,
        },
      ],
      rows: [{ cells: { count: -5 } }],
    })
    expect(toCsv(r)).toContain('-5')
  })

  it('quotes fields containing commas', () => {
    const csv = toCsv(
      result({
        rows: [
          { cells: { customer: 'Acme, Ltd', amount: '1', currency: 'USD' } },
        ],
      })
    )
    expect(csv).toContain('"Acme, Ltd"')
  })

  it('quotes fields containing double quotes by doubling them', () => {
    const csv = toCsv(
      result({
        rows: [
          { cells: { customer: 'Say "hi"', amount: '1', currency: 'USD' } },
        ],
      })
    )
    expect(csv).toContain('"Say ""hi"""')
  })

  it('quotes fields containing newlines', () => {
    const csv = toCsv(
      result({
        rows: [{ cells: { customer: 'a\nb', amount: '1', currency: 'USD' } }],
      })
    )
    expect(csv).toContain('"a\nb"')
  })

  it('guards text starting with equals', () => {
    const csv = toCsv(
      result({
        rows: [{ cells: { customer: '=1+1', amount: '1', currency: 'USD' } }],
      })
    )
    expect(csv).toContain("'=1+1")
  })

  it('guards text starting with plus', () => {
    const csv = toCsv(
      result({
        rows: [{ cells: { customer: '+123', amount: '1', currency: 'USD' } }],
      })
    )
    expect(csv).toContain("'+123")
  })

  it('guards text starting with minus', () => {
    const csv = toCsv(
      result({
        rows: [{ cells: { customer: '-5', amount: '1', currency: 'USD' } }],
      })
    )
    expect(csv).toContain("'-5")
  })

  it('guards text starting with at', () => {
    const csv = toCsv(
      result({
        rows: [{ cells: { customer: '@user', amount: '1', currency: 'USD' } }],
      })
    )
    expect(csv).toContain("'@user")
  })

  it('never guards money cells so negatives survive', () => {
    const csv = toCsv(
      result({
        rows: [
          { cells: { customer: 'Acme', amount: '-25.00', currency: 'USD' } },
        ],
      })
    )
    expect(csv).toContain(',-25.00,')
    expect(csv).not.toContain("'-25.00")
  })

  it('guards formula text even in money columns', () => {
    const csv = toCsv(
      result({
        rows: [
          { cells: { customer: 'Acme', amount: '=1+1', currency: 'USD' } },
        ],
      })
    )
    expect(csv).toContain("'=1+1")
  })

  it('never guards number cells', () => {
    const r = result({
      columns: [
        {
          key: 'count',
          label: 'Count',
          type: 'number',
          align: 'right',
          defaultVisible: true,
          sortable: true,
          groupable: false,
        },
      ],
      rows: [{ cells: { count: -7 } }],
    })
    expect(toCsv(r)).not.toContain("'-7")
  })

  it('keeps one row per currency when grouped', () => {
    const csv = toCsv(
      result({
        rows: [
          { cells: { customer: 'Acme', amount: '10', currency: 'JMD' } },
          { cells: { customer: 'Acme', amount: '20', currency: 'USD' } },
        ],
      })
    )
    expect(csv).toContain('Acme,10,JMD\r\nAcme,20,USD\r\n')
  })

  it('uses CRLF line endings per RFC 4180', () => {
    const csv = toCsv(
      result({
        rows: [{ cells: { customer: 'a', amount: '1', currency: 'USD' } }],
      })
    )
    expect(csv.endsWith('\r\n')).toBe(true)
  })
})
