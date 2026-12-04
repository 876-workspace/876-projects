import type { AiReportFilter } from '../reports.ai-repository.js'
import { windowOfReport, type ReportContext } from './types.js'

/** The repository filter and read limit of an execution report. */
export function executionFilter(context: ReportContext) {
  const { scope } = context
  const filter: AiReportFilter = {
    ...windowOfReport(context),
    ...(scope.type === 'project' ? { projectId: scope.id } : {}),
    ...(scope.type === 'user' ? { userId: scope.id } : {}),
  }
  const readable = context.access ? [...context.access.projectIds] : undefined
  return { filter, readable }
}
