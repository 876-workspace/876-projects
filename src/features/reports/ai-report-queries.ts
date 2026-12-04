import type { AiDeliveryExport, AiDeliveryReportQuery } from '@/types/reporting'
import type { ReportRunQuery } from '@876/projects/reports'

type RunQuery = Omit<ReportRunQuery, 'limit' | 'cursor'>

const RESULT_GROUP = ['role', 'model', 'harness', 'route', 'outcome']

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
    dimension: 'model' | 'provider' | 'harness' | 'route',
    period: AiDeliveryReportQuery
  ) => executionQuery(`${dimension}-usage`, period),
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
    name.slice('usage/'.length) as 'model' | 'provider' | 'harness' | 'route',
    period
  )
}
