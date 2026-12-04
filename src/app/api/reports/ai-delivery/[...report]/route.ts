import 'server-only'

import { reportToCsv, type ReportResult } from '@876/projects/reports'
import { apiJson } from '@876/projects/shared/core/api'
import {
  csvDownload,
  searchParamsOf,
  serviceFailure,
} from '@/app/api/_lib/reporting-api'
import {
  aiExportQuery,
  aiReportQueries,
} from '@/features/reports/ai-report-queries'
import { overviewTotals } from '@/features/reports/ai-report-rows'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import {
  aiDeliveryExportSchema,
  aiDeliveryExportQuerySchema,
  type AiDeliveryExport,
  type AiDeliveryReportQuery,
} from '@/types/reporting'

export const runtime = 'nodejs'

/** The overview is the totals of the execution summary, one figure per line. */
function overviewCsv(result: ReportResult): string {
  const column = (key: string, label: string) => ({
    key,
    label,
    type: 'string' as const,
    align: 'left' as const,
    defaultVisible: true,
    sortable: false,
    groupable: false,
  })
  return reportToCsv({
    columns: [column('metric', 'metric'), column('count', 'count')],
    rows: Object.entries(overviewTotals(result)).map(([metric, count]) => ({
      cells: { metric, count },
    })),
  })
}

async function exportCsv(
  orgId: string,
  name: AiDeliveryExport,
  period: AiDeliveryReportQuery,
  signal: AbortSignal
) {
  if (name === 'overview') {
    const result = await projects.reports.run(
      orgId,
      aiReportQueries.overview(period),
      { signal }
    )
    return result.error !== null
      ? result
      : { data: overviewCsv(result.data), error: null }
  }
  if (name === 'results') {
    // Sessions by outcome, then submitted reports by result.
    const [executions, reports] = await Promise.all([
      projects.reports.export(orgId, aiReportQueries.executionResults(period), {
        signal,
      }),
      projects.reports.export(orgId, aiReportQueries.reportResults(period), {
        signal,
      }),
    ])
    if (executions.error !== null) return executions
    if (reports.error !== null) return reports
    return { data: `${executions.data}\r\n${reports.data}`, error: null }
  }
  return projects.reports.export(orgId, aiExportQuery(name, period), { signal })
}

export async function GET(
  request: Request,
  context: { params: Promise<{ report: string[] }> }
) {
  const name = aiDeliveryExportSchema.safeParse(
    (await context.params).report.join('/')
  )
  if (!name.success)
    return apiJson({ error: 'Report not found.' }, { status: 404 })

  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.view',
  })
  if (auth.response) return auth.response

  const query = aiDeliveryExportQuerySchema.safeParse(searchParamsOf(request))
  if (!query.success)
    return apiJson(
      { error: 'Enter a valid report period and project.' },
      { status: 422 }
    )

  const csv = await exportCsv(auth.orgId, name.data, query.data, request.signal)
  if (csv.error !== null)
    return serviceFailure(
      csv.error,
      'The AI Delivery report could not be exported.'
    )

  return csvDownload(csv.data, `ai-delivery-${name.data.replace('/', '-')}.csv`)
}
