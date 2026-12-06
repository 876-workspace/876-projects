import type { AiDeliveryUsageRow } from '@876/projects/contracts'

import { resolveCatalogLabels } from '../../ai-catalog/index.js'
import * as repository from '../reports.ai-repository.js'
import { executionFilter } from './execution-filter.js'
import {
  done,
  type ReportCells,
  type ReportContext,
  type ReportExecutor,
} from './types.js'

export type UsageDimension = 'model' | 'harness' | 'provider' | 'route'

/** Usage rows of one dimension with their catalog names. */
export async function listUsageCells(
  context: ReportContext,
  dimension: UsageDimension,
  orchestratorsOnly = false
): Promise<ReportCells[]> {
  const { filter, readable } = executionFilter(context)
  const found: AiDeliveryUsageRow[] = await repository.retrieveAiUsage(
    context.tenantId,
    filter,
    dimension,
    orchestratorsOnly,
    readable
  )
  const labels = await resolveCatalogLabels(
    dimension,
    found.map((row) => row.key)
  )
  return found.map((row) => ({
    key: row.key,
    label:
      labels.get(row.key) ?? (row.key === 'unknown' ? 'Unknown' : row.key),
    executions: row.executions,
    orchestrator: row.orchestrator,
    implementer: row.implementer,
    reviewer: row.reviewer,
    researcher: row.researcher,
    verifier: row.verifier,
    completed: row.completed,
    failed: row.failed,
    'final-reports': row.finalReports,
    'average-duration-ms': row.averageDurationMs,
    'distinct-runs': row.distinctRuns,
    'distinct-issues': row.distinctIssues,
  }))
}

export const usageExecutor =
  (dimension: UsageDimension): ReportExecutor =>
  async (context) =>
    done({ rows: await listUsageCells(context, dimension) })
