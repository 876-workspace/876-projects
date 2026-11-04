import { describe, expect, it, vi } from 'vitest'

import type { ReportQuery } from '@876/projects/shared/reports/query'
import type { ReportResult } from '@876/projects/shared/reports/result'

vi.mock('server-only', () => ({}))

import {
  exportSavedReportCsv,
  exportSystemReportCsv,
  type ReportRunTransport,
  type SavedReportSpecTransport,
} from './export.js'

function columns(): ReportResult['columns'] {
  return [
    { key: 'customer', label: 'Customer', type: 'string', align: 'left', defaultVisible: true, sortable: true, groupable: true },
    { key: 'amount', label: 'Amount', type: 'money', align: 'right', defaultVisible: true, sortable: true, groupable: false },
  ]
}

function page(
  cells: Array<Record<string, string | number | boolean | null>>,
  options: { hasMore?: boolean; nextCursor?: string } = {}
): ReportResult {
  return {
    object: 'report-result',
    report: {
      key: 'sales-by-customer',
      version: 1,
      name: 'Sales by Customer',
      generatedAt: 1_757_000_000,
    },
    context: {
      timezone: 'America/Jamaica',
      period: { from: 1_000, to: 2_000, key: 'custom' as const },
      currencyMode: 'grouped',
      filters: null,
      sort: [{ field: 'amount', direction: 'desc' as const }],
    },
    columns: columns(),
    rows: cells.map((row) => ({ cells: row })),
    hasMore: options.hasMore ?? false,
    ...(options.nextCursor ? { nextCursor: options.nextCursor } : {}),
  }
}

function transport(pages: ReportResult[]): ReportRunTransport {
  let calls = 0
  const run = vi.fn(async (_key: string, query: ReportQuery) => {
    // Repeat the last stubbed page so multi-page exports keep paging.
    const next = pages[Math.min(calls, pages.length - 1)]
    calls += 1
    if (!next) throw new Error('No stubbed pages.')
    void query
    return { data: next, error: null }
  })
  return { run }
}

describe('exportSystemReportCsv', () => {
  it('serializes the first page to CSV', async () => {
    const run = transport([page([{ customer: 'Acme', amount: '10' }])])
    const out = await exportSystemReportCsv(run, 'sales-by-customer', {
      period: 'this-month',
    })
    expect('csv' in out && out.csv).toContain('Acme,10')
  })

  it('follows cursors without truncating silently', async () => {
    const run = transport([
      page([{ customer: 'a', amount: '1' }], { hasMore: true, nextCursor: 'c1' }),
      page([{ customer: 'b', amount: '2' }]),
    ])
    const out = await exportSystemReportCsv(run, 'sales-by-customer', {
      period: 'this-month',
    })
    expect('csv' in out && out.csv).toContain('a,1')
    expect('csv' in out && out.csv).toContain('b,2')
  })

  it('returns export-too-large instead of truncating past 10k rows', async () => {
    const big = page(
      Array.from({ length: 500 }, (_, i) => ({
        customer: `c${i}`,
        amount: '1',
      })),
      { hasMore: true, nextCursor: 'c' }
    )
    const out = await exportSystemReportCsv(transport([big]), 'sales-by-customer', {
      period: 'this-month',
    })
    expect('error' in out && out.error.code).toBe('reports/export-too-large')
  })

  it('returns 404 for an unknown report key', async () => {
    const run = transport([])
    const out = await exportSystemReportCsv(run, 'nope', {
      period: 'this-month',
    })
    expect('error' in out && out.error.code).toBe('reports/report-not-found')
    expect('error' in out && out.status).toBe(404)
  })

  it('rejects invalid URL parameters instead of exporting defaults', async () => {
    const run = transport([])
    const out = await exportSystemReportCsv(run, 'sales-by-customer', {
      period: 'not-a-period',
    })
    expect('error' in out && out.error.code).toBe('reports/invalid-query')
    expect('error' in out && out.status).toBe(422)
  })
})

describe('exportSavedReportCsv', () => {
  const spec: {
    baseReportKey: string
    baseReportVersion: number
    config: ReportQuery
  } = {
    baseReportKey: 'sales-by-customer',
    baseReportVersion: 1,
    config: { period: { key: 'this-month' } },
  }

  function savedApi(): SavedReportSpecTransport {
    return {
      retrieve: vi.fn(async () => ({ data: spec, error: null })),
    }
  }

  it('exports a saved spec through the base run', async () => {
    const out = await exportSavedReportCsv(
      transport([page([{ customer: 'Acme', amount: '5' }])]),
      savedApi(),
      'srpt_1'
    )
    expect('csv' in out && out.csv).toContain('Acme,5')
    expect('csv' in out && out.filename).toBe('sales-by-customer.csv')
  })

  it('maps a missing saved report to 404 without running', async () => {
    const run = transport([])
    const missing: SavedReportSpecTransport = {
      retrieve: vi.fn(async () => ({
        data: null,
        error: { code: 'reports/saved-report-not-found', message: 'Missing' },
      })),
    }
    const out = await exportSavedReportCsv(run, missing, 'srpt_1')
    expect('error' in out && out.status).toBe(404)
  })

  it('refuses a saved spec whose base version drifted', async () => {
    const run = transport([])
    const drifted: SavedReportSpecTransport = {
      retrieve: vi.fn(async () => ({
        data: { ...spec, baseReportVersion: 0 },
        error: null,
      })),
    }
    const out = await exportSavedReportCsv(run, drifted, 'srpt_1')
    expect('error' in out && out.error.code).toBe(
      'reports/saved-report-degraded'
    )
    expect('error' in out && out.status).toBe(422)
  })

  it('refuses a saved spec whose config no longer validates', async () => {
    const run = transport([])
    const staleConfig: ReportQuery = {
      period: { key: 'this-month' },
      columns: ['no-such-column'],
    }
    const stale: SavedReportSpecTransport = {
      retrieve: vi.fn(async () => ({
        data: { ...spec, config: staleConfig },
        error: null,
      })),
    }
    const out = await exportSavedReportCsv(run, stale, 'srpt_1')
    expect('error' in out && out.error.code).toBe(
      'reports/saved-report-degraded'
    )
  })
})
