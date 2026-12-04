import type { ReportResult } from '@876/projects/reports'

type Cells = ReportResult['rows'][number]['cells']

/** A run result holding the given rows, as the report endpoint answers. */
export function reportResult(
  rows: Cells[],
  extra: Partial<ReportResult> = {}
): ReportResult {
  return {
    object: 'report-result',
    report: { key: 'test', name: 'Test', generatedAt: 0 },
    context: {
      scope: { type: 'organization' },
      timezone: 'UTC',
      period: null,
      filters: null,
      group: [],
      sort: [],
    },
    columns: [],
    rows: rows.map((cells) => ({ cells })),
    totals: [],
    warnings: [],
    totalCount: rows.length,
    hasMore: false,
    nextCursor: null,
    ...extra,
  }
}
