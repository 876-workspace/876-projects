import type { AiDeliveryExport, AiDeliveryReportQuery } from '@/types/reporting'
import type { FilterNode, ReportRunQuery } from '@876/projects/reports'

type RunQuery = Omit<ReportRunQuery, 'limit' | 'cursor'>

export type AiUsageReportKeyDimension =
  | 'developer'
  | 'family'
  | 'family-root'
  | 'model'
  | 'effort'
  | 'model-effort'
  | 'provider'
  | 'harness'
  | 'route'

const RESULT_GROUP = ['role', 'model', 'harness', 'route', 'outcome']

function treeFilterNode(period: AiDeliveryReportQuery): FilterNode | undefined {
  const nodes: FilterNode[] = []
  if (period.developer)
    nodes.push({ field: 'developer', op: 'eq', value: period.developer })
  if (period.family)
    nodes.push({ field: 'family', op: 'eq', value: period.family })
  if (period.model)
    nodes.push({ field: 'model', op: 'eq', value: period.model })
  if (period.effort)
    nodes.push({ field: 'effort', op: 'eq', value: period.effort })
  if (nodes.length === 0) return undefined
  return nodes.length === 1 ? nodes[0] : { and: nodes }
}

function executionQuery(
  key: string,
  { from, to, projectId }: AiDeliveryReportQuery,
  extra: Partial<RunQuery> = {}
): RunQuery {
  return {
    key,
    scope: projectId
      ? { type: 'project', id: projectId }
      : { type: 'organization' },
    period: { key: 'custom', from, to },
    ...extra,
  }
}

/** The run queries behind each section of the AI runs page. */
export const aiReportQueries = {
  overview: (period: AiDeliveryReportQuery) =>
    executionQuery('execution-summary', period),
  executionResults: (period: AiDeliveryReportQuery) =>
    executionQuery('execution-summary', period, { group: RESULT_GROUP }),
  reportResults: (period: AiDeliveryReportQuery) =>
    executionQuery('execution-summary', period, {
      group: [...RESULT_GROUP, 'accepted'],
      filters: { field: 'record', op: 'eq', value: 'report' },
    }),
  usage: (
    dimension: AiUsageReportKeyDimension,
    period: AiDeliveryReportQuery
  ) => {
    const filters = treeFilterNode(period)
    return executionQuery(
      `${dimension}-usage`,
      period,
      filters ? { filters } : {}
    )
  },
  orchestration: (period: AiDeliveryReportQuery) =>
    executionQuery('orchestration', period),
  retries: (period: AiDeliveryReportQuery) =>
    executionQuery('execution-retries', period),
}

/** The query one CSV export button asks for, except the two-part exports. */
export function aiExportQuery(
  name: Exclude<AiDeliveryExport, 'overview' | 'results'>,
  period: AiDeliveryReportQuery
): RunQuery {
  if (name === 'orchestration') return aiReportQueries.orchestration(period)
  if (name === 'retries') return aiReportQueries.retries(period)
  return aiReportQueries.usage(
    name.slice('usage/'.length) as AiUsageReportKeyDimension,
    period
  )
}
