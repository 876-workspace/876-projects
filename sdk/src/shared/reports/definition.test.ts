import { describe, expect, it } from 'vitest'

import { defineReport, type ReportDefinition } from './definition.js'

function valid(overrides: Partial<ReportDefinition> = {}): ReportDefinition {
  return {
    key: 'sales-report',
    version: 1,
    name: 'Sales report',
    description: 'Sales by customer.',
    category: 'sales',
    keywords: ['sales'],
    grain: 'customer',
    period: {
      kind: 'range',
      dateField: 'document-date',
      default: 'this-month',
    },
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
        sortable: false,
        groupable: false,
      },
    ],
    filters: [
      { key: 'customer', label: 'Customer', type: 'string', operators: ['eq'] },
    ],
    defaultSort: [{ field: 'customer', direction: 'asc' }],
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
    inclusion: 'Includes issued documents.',
    ...overrides,
  }
}

describe('defineReport', () => {
  it('returns a valid definition unchanged', () =>
    expect(defineReport(valid())).toEqual(valid()))
  it('rejects a non-kebab report key', () =>
    expect(() => defineReport(valid({ key: 'Sales Report' }))).toThrow())
  it('rejects a non-kebab category', () =>
    expect(() => defineReport(valid({ category: 'Sales Reports' }))).toThrow())
  it('rejects a non-positive version', () =>
    expect(() => defineReport(valid({ version: 0 }))).toThrow())
  it('rejects a missing grain', () =>
    expect(() => defineReport(valid({ grain: '' }))).toThrow())
  it('rejects duplicate column keys', () =>
    expect(() =>
      defineReport(
        valid({ columns: [valid().columns[0]!, valid().columns[0]!] })
      )
    ).toThrow('duplicate column'))
  it('rejects duplicate filter keys', () =>
    expect(() =>
      defineReport(
        valid({ filters: [valid().filters[0]!, valid().filters[0]!] })
      )
    ).toThrow('duplicate filter'))
  it('rejects a filter without a column', () =>
    expect(() =>
      defineReport(
        valid({ filters: [{ ...valid().filters[0]!, key: 'missing' }] })
      )
    ).toThrow('not a column'))
  it('rejects an unknown default sort field', () =>
    expect(() =>
      defineReport(
        valid({ defaultSort: [{ field: 'missing', direction: 'asc' }] })
      )
    ).toThrow('not a column'))
  it('rejects a non-sortable default sort field', () =>
    expect(() =>
      defineReport(
        valid({ defaultSort: [{ field: 'amount', direction: 'desc' }] })
      )
    ).toThrow('not sortable'))
  it('rejects an unknown grouping field', () =>
    expect(() => defineReport(valid({ groupings: ['missing'] }))).toThrow(
      'not a column'
    ))
  it('rejects a non-groupable grouping field', () =>
    expect(() => defineReport(valid({ groupings: ['amount'] }))).toThrow(
      'not groupable'
    ))
  it('rejects an unknown drilldown field', () =>
    expect(() => defineReport(valid({ drilldowns: ['missing'] }))).toThrow(
      'not declared'
    ))
  it('accepts a declared drilldown field', () =>
    expect(
      defineReport(valid({ drilldowns: ['customer'] })).drilldowns
    ).toEqual(['customer']))
})
