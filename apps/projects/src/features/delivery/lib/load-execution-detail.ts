import 'server-only'
import { projects } from '@/lib/clients/projects'

/** Resolve the tenant-scoped primary resource before requesting its evidence. */
export async function loadExecutionDetail(
  orgId: string,
  executionId: string,
  reportCursor?: string
) {
  const delivery = projects.delivery
  const execution = await delivery.executions.retrieve(orgId, executionId)
  if (execution.error) return execution
  const row = execution.data
  const [run, executions, reports, checks, step, brief] = await Promise.all([
    delivery.runs.retrieve(orgId, row.runId),
    delivery.executions.list(orgId, row.runId),
    delivery.reports.list(orgId, {
      executionId: row.id,
      limit: 50,
      startingAfter: reportCursor,
    }),
    delivery.verificationChecks.list(orgId, row.runId),
    row.stepId ? delivery.steps.retrieve(orgId, row.stepId) : null,
    row.briefId ? delivery.briefs.retrieve(orgId, row.briefId) : null,
  ])
  // Development links belong to the Issue. Preserve expected errors rather
  // than translating missing evidence into an empty list.
  const [issue, development] = run.error
    ? [run, run]
    : await Promise.all([
        projects.issues.retrieve(orgId, run.data.issueId),
        projects.developmentLinks.list(orgId, run.data.issueId),
      ])
  return {
    data: {
      execution: row,
      run,
      issue,
      executions,
      reports,
      checks,
      step,
      brief,
      development,
    },
    error: null,
  } as const
}
