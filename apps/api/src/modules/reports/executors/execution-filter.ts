import { requiredEquality } from '@876/projects/reports'
import type { AiReportFilter } from '../reports.ai-repository.js'
import { windowOfReport, type ReportContext } from './types.js'

function eqString(context: ReportContext, field: string): string | undefined {
  const value = requiredEquality(context.query.filters, field)
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

/** The repository filter and read limit of an execution report. */
export function executionFilter(context: ReportContext) {
  const { scope } = context
  const developer = eqString(context, 'developer')
  const family = eqString(context, 'family')
  const model = eqString(context, 'model')
  const effort = eqString(context, 'effort')
  const filter: AiReportFilter = {
    ...windowOfReport(context),
    ...(scope.type === 'project' ? { projectId: scope.id } : {}),
    ...(scope.type === 'user' ? { userId: scope.id } : {}),
    ...(developer ? { developer } : {}),
    ...(family ? { family } : {}),
    ...(model ? { model } : {}),
    ...(effort ? { effort } : {}),
  }
  const readable = context.access ? [...context.access.projectIds] : undefined
  return { filter, readable }
}
