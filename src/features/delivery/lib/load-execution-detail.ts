import 'server-only'
import type { Run } from '@876/projects/contracts'
import { projects } from '@/lib/clients/projects'
import { buildUsageSummaryQueryForRun } from '../components/timeline/timeline-model.js'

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
    delivery.verifications.list(orgId, row.runId),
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

/**
 * Load timeline, step/task, decision, rollup, and usage context for the
 * Execution detail workspace after the primary execution has been authorized.
 */
export async function loadExecutionTimelineContext(
  orgId: string,
  runId: string,
  executionId: string,
  run: Run | null,
  now: number
) {
  const delivery = projects.delivery
  const [
    runtimeTimeline,
    taskRollups,
    steps,
    tasks,
    briefs,
    decisions,
    usageSummary,
  ] = await Promise.all([
    projects.runtime.timeline(orgId, executionId, { limit: 1000 }),
    projects.runtime.taskRollups(orgId, runId),
    delivery.steps.list(orgId, runId),
    delivery.tasks.list(orgId, runId),
    delivery.briefs.list(orgId, runId),
    delivery.decisions.list(orgId, runId),
    run
      ? delivery.usage.summary(orgId, buildUsageSummaryQueryForRun(run, now))
      : Promise.resolve({ data: null, error: null }),
  ])
  return {
    runtimeTimeline,
    taskRollups,
    steps,
    tasks,
    briefs,
    decisions,
    usageSummary,
  } as const
}
