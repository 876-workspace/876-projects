import { describe, expect, it } from 'vitest'

import { projectsMetricRegistry } from '../metrics/index.js'
import { reportToCsv } from './csv.js'
import { defineReport, reportDefinitionSchema } from './definition.js'
import { parseReportQuery } from './query.js'
import { projectsReportRegistry } from './registry/index.js'
import type { ReportResult } from './result.js'
import {
  reportQueryFromSearchParams,
  reportQueryToSearchParams,
} from './url.js'
import { toDeliveryReport, toTimeReport, workReportQuery } from './views.js'

const details = projectsReportRegistry.get('issue-details')!
const org = { type: 'organization' as const }

describe('report definitions', () => {
  it('registers every report of the catalogue', () =>
    expect(
      projectsReportRegistry.list().map((definition) => definition.key)
    ).toEqual([
      'issue-summary',
      'issue-details',
      'issue-aging',
      'blocked-issues',
      'overdue-issues',
      'project-health',
      'project-progress',
      'goal-progress',
      'scope-changes',
      'issue-cycle-time',
      'time-summary',
      'time-details',
      'budget-variance',
      'workload',
      'delivery',
      'execution-summary',
      'execution-details',
      'execution-retries',
      'developer-usage',
      'family-root-usage',
      'family-usage',
      'model-usage',
      'effort-usage',
      'model-effort-usage',
      'harness-usage',
      'provider-usage',
      'route-usage',
      'orchestration',
    ]))

  it.each(projectsReportRegistry.list())(
    '$key parses and reconciles only registered metrics',
    (definition) => {
      expect(reportDefinitionSchema.safeParse(definition).success).toBe(true)
      for (const key of definition.reconciles)
        expect(projectsMetricRegistry.get(key)).toBeDefined()
    }
  )

  it('refuses a default sort on an unknown column', () =>
    expect(() =>
      defineReport({
        ...details,
        defaultSort: [{ field: 'nope', direction: 'asc' }],
      })
    ).toThrow('is not a column'))
})

describe('report queries', () => {
  it('applies the default sort', () =>
    expect(
      parseReportQuery(details, { key: 'issue-details', scope: org }).data?.sort
    ).toEqual(details.defaultSort))

  it.each([
    ['column', { columns: ['secret'] }],
    ['filter', { filters: { field: 'secret', op: 'eq', value: 1 } }],
    ['operator', { filters: { field: 'priority', op: 'gt', value: 1 } }],
    ['sort', { sort: [{ field: 'secret', direction: 'asc' }] }],
    ['grouping', { group: ['priority'] }],
  ])('refuses an unknown %s', (_name, extra) =>
    expect(
      parseReportQuery(details, { key: 'issue-details', scope: org, ...extra })
        .error?.code
    ).toBe('reports/invalid-query')
  )

  it('survives the export URL', () => {
    const query = workReportQuery({ from: 100, to: 200 }, 'prj_1')
    expect(
      reportQueryFromSearchParams(reportQueryToSearchParams(query))
    ).toEqual(query)
  })
})

describe('CSV', () => {
  it('writes labels, quotes cells and guards formulas', () => {
    const [identifier, title] = details.columns.filter((column) =>
      ['identifier', 'title'].includes(column.key)
    )
    expect(
      reportToCsv({
        columns: [identifier!, title!],
        rows: [
          { cells: { identifier: 'A-1', title: '=1+1, "x"' } },
          { cells: { identifier: 'A-2', title: null } },
        ],
      })
    ).toBe('Issue,Title\r\nA-1,"\'=1+1, ""x"""\r\nA-2,\r\n')
  })
})

describe('report views', () => {
  const result = (
    rows: ReportResult['rows'],
    extra: Partial<ReportResult> = {}
  ) => ({ rows, totals: [], warnings: [], ...extra }) as unknown as ReportResult

  it('reads time rows by their grouping', () =>
    expect(
      toTimeReport(
        result([
          {
            cells: {
              issue: null,
              'issue-label': 'unassigned',
              'billable-minutes': 5,
              'non-billable-minutes': 0,
            },
          },
        ]),
        'issue',
        { from: 1, to: 2 }
      ).data
    ).toEqual([
      {
        key: 'unassigned',
        label: 'unassigned',
        billableMinutes: 5,
        nonBillableMinutes: 0,
      },
    ]))

  it('keeps a delivery figure without samples empty with its reason', () => {
    const report = toDeliveryReport(
      result([], {
        totals: [
          {
            currency: null,
            cells: { 'lead-time': null, 'lead-time-samples': 1 },
          },
        ],
        warnings: [
          { code: 'x', column: 'lead-time', message: 'Not enough yet' },
        ],
      }),
      { from: 1, to: 2 }
    )
    expect(report.leadTimeSeconds).toEqual({
      value: null,
      sampleSize: 1,
      reason: 'Not enough yet',
    })
  })
})
