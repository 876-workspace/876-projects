import { describe, expect, it } from 'vitest'
import { defineReport, type ReportDefinition } from './definition.js'
import { createReportRegistry } from './registry.js'

function report(key = 'first-report'): ReportDefinition {
  return defineReport({
    key,
    version: 1,
    name: 'First',
    description: 'First report.',
    category: 'sales',
    keywords: [],
    grain: 'customer',
    period: { kind: 'range', dateField: 'date', default: 'today' },
    currencyMode: 'grouped',
    columns: [
      {
        key: 'name',
        label: 'Name',
        type: 'string',
        align: 'left',
        defaultVisible: true,
        sortable: true,
        groupable: true,
      },
    ],
    filters: [],
    defaultSort: [{ field: 'name', direction: 'asc' }],
    capabilities: {
      pin: true,
      customize: true,
      save: true,
      export: true,
      print: true,
      compare: false,
      group: false,
      chart: false,
    },
    inclusion: 'Includes records.',
  })
}

describe('createReportRegistry', () => {
  it('preserves definition order', () =>
    expect(
      createReportRegistry('billing', [
        report('first-report'),
        report('second-report'),
      ])
        .list()
        .map((entry) => entry.key)
    ).toEqual(['first-report', 'second-report']))
  it('rejects duplicate keys', () =>
    expect(() => createReportRegistry('billing', [report(), report()])).toThrow(
      'Duplicate'
    ))
  it('rejects an empty app', () =>
    expect(() => createReportRegistry(' ', [report()])).toThrow(
      'app is required'
    ))
})
