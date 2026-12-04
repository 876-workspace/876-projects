import { requiredEquality } from '@876/projects/reports'

import * as repository from '../reports.ai-repository.js'
import { executionFilter } from './execution-filter.js'
import { done, type ReportCells, type ReportExecutor } from './types.js'

const kebab = (key: string) =>
  key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)

export const executionSummaryExecutor: ReportExecutor = async (context) => {
  const record =
    requiredEquality(context.query.filters, 'record') === 'report'
      ? 'report'
      : 'execution'
  const { filter, readable } = executionFilter(context)
  const [results, overview] = await Promise.all([
    repository.retrieveAiResults(context.tenantId, filter, readable),
    record === 'execution'
      ? repository.retrieveAiOverview(context.tenantId, filter, readable)
      : null,
  ])
  const found = record === 'report' ? results.reports : results.executions
  const rows = found.map((row) => ({
    record,
    outcome: record === 'report' ? row.result : row.status,
    role: row.role,
    model: row.modelKey,
    harness: row.harnessKey,
    route: row.routeKey,
    accepted: row.accepted,
    records: row.count,
  }))
  const totals: ReportCells = Object.fromEntries(
    Object.entries(overview ?? {}).map(([key, value]) => [kebab(key), value])
  )
  return done({ rows, totals: () => totals })
}
