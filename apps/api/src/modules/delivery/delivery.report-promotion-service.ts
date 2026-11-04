import { getError } from '../../http/errors.js'
import * as docs from '../docs/index.js'
import * as repository from './delivery.repository.js'
import { resolveEnabledTenant, resolveRun } from './delivery.service.js'
import { retrieveExecutionReport } from './delivery.report-service.js'

export async function promoteExecutionReport(organizationId: string, reportId: string) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const report = await retrieveExecutionReport(organizationId, reportId)
  if (report.error) return report
  if (report.data.status !== 'final' || !['research', 'design'].includes(report.data.kind))
    return { data: null, error: getError('projects/invalid-request', { description: 'Only final research or design reports can be promoted to Docs.' }) }
  const execution = await repository.retrieveExecution(tenant.data.id, report.data.executionId)
  if (!execution) return { data: null, error: getError('projects/execution-not-found') }
  const run = await resolveRun(tenant.data.id, execution.runId)
  if (run.error) return run
  return docs.writeReportDraft(organizationId, {
    tenantId: tenant.data.id, projectId: run.data.projectId, runId: run.data.id,
    executionId: execution.id, reportId, title: report.data.title, summary: report.data.summary,
    bodyMarkdown: report.data.bodyMarkdown, artifactMetadata: report.data.artifactMetadata,
  })
}
