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

export type UsageDimension = repository.AiUsageDimension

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
    readable,
    context.money
  )
  const unresolvedKeys = found
    .filter((row) => row.key !== 'unknown' && row.label === row.key)
    .map((row) => row.key)
  const labels =
    unresolvedKeys.length > 0
      ? await resolveCatalogLabels(dimension, unresolvedKeys)
      : new Map<string, string>()
  return found.map((row) => ({
    key: row.key,
    label:
      row.key === 'unknown'
        ? 'Unknown'
        : row.label !== row.key
          ? row.label
          : (labels.get(row.key) ?? row.key),
    requested: Boolean(row.requested),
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
    'input-tokens': row.inputTokens,
    'cached-input-tokens': row.cachedInputTokens,
    'output-tokens': row.outputTokens,
    'reasoning-tokens': row.reasoningTokens,
    'api-value': row.apiValue,
    currency: row.currency,
    'unpriced-requests': row.unpricedRequests,
    cash: row.cash,
    'cash-currency': row.cashCurrency,
    'cash-state': row.cashState,
    'unknown-funding-requests': row.unknownFundingRequests,
    restricted: Boolean(row.restricted),
    ...(filter.developer ? { developer: filter.developer } : {}),
    ...(filter.family ? { family: filter.family } : {}),
    ...(filter.model ? { model: filter.model } : {}),
    ...(filter.effort ? { effort: filter.effort } : {}),
  }))
}

export const usageExecutor =
  (dimension: UsageDimension): ReportExecutor =>
  async (context) =>
    done({ rows: await listUsageCells(context, dimension) })
