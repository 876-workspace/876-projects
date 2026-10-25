import 'server-only'
import { projects } from '@/lib/clients/projects'
import { loadExecutionDetail } from './load-execution-detail.js'

export async function loadReportDetail(
  orgId: string,
  reportId: string,
  reportCursor?: string
) {
  const report = await projects.delivery.reports.retrieve(orgId, reportId)
  if (report.error) return report
  const context = await loadExecutionDetail(
    orgId,
    report.data.executionId,
    reportCursor
  )
  const project = context.data?.run.data
    ? await projects.projects.retrieve(orgId, context.data.run.data.projectId)
    : null
  return {
    data: { report: report.data, context, project },
    error: null,
  } as const
}
