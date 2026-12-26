import type { RunMilestone } from '@876/projects/contracts'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { listRunPlanEvidence } from '../run-tasks/index.js'
import { listRunDevelopmentEvidence } from '../development-links/index.js'
import { resolveOrganizationId } from '../tenants/index.js'
import {
  listRunExecutionEvidence,
  listRunReportEvidence,
} from './delivery.milestone-repository.js'

type Evidence = {
  tasks: Awaited<ReturnType<typeof listRunPlanEvidence>>
  executions: Awaited<ReturnType<typeof listRunExecutionEvidence>>
  reports: Awaited<ReturnType<typeof listRunReportEvidence>>
  links: Awaited<ReturnType<typeof listRunDevelopmentEvidence>>
}

/**
 * One first-earned entry per kind, with stable ordering and source attribution.
 * Keyed by Run id for what the Run earned, and by Execution id for what one
 * Execution did itself: its launch, reports, pull requests and deploys.
 */
export function deriveRunMilestones(
  organizationId: string,
  runIds: string[],
  evidence: Evidence
): Map<string, RunMilestone[]> {
  const result = new Map(runIds.map((id) => [id, [] as RunMilestone[]]))
  const executionRuns = new Map(
    evidence.executions.map((execution) => [execution.id, execution.runId])
  )
  const base = `/v1/organizations/${encodeURIComponent(organizationId)}/delivery`
  const add = (
    runId: string,
    executionId: string | null,
    kind: RunMilestone['kind'],
    at: bigint | number,
    type: RunMilestone['source']['type'],
    id: string,
    url: string
  ) => {
    const milestone = { kind, at: Number(at), source: { type, id, url } }
    result.get(runId)?.push(milestone)
    if (executionId === null) return
    const own = result.get(executionId)
    if (own) own.push(milestone)
    else result.set(executionId, [milestone])
  }
  for (const task of evidence.tasks)
    add(
      task.runId,
      null,
      'plan-posted',
      task.createdAt,
      'run-task',
      task.taskId,
      `${base}/tasks/${encodeURIComponent(task.taskId)}`
    )
  for (const execution of evidence.executions) {
    if (execution.parentExecutionId && execution.startedAt !== null)
      add(
        execution.runId,
        execution.id,
        'worker-launched',
        execution.startedAt,
        'execution',
        execution.id,
        `${base}/executions/${encodeURIComponent(execution.id)}`
      )
  }
  for (const report of evidence.reports) {
    const url = `${base}/reports/${encodeURIComponent(report.id)}`
    add(
      report.execution.runId,
      report.executionId,
      'report-filed',
      report.submittedAt,
      'execution-report',
      report.id,
      url
    )
    if (
      report.kind === 'verification' &&
      report.status === 'final' &&
      report.finalizedAt !== null
    ) {
      if (report.result === 'completed' || report.result === 'failed')
        add(
          report.execution.runId,
          report.executionId,
          report.result === 'completed'
            ? 'verification-passed'
            : 'verification-failed',
          report.finalizedAt,
          'execution-report',
          report.id,
          url
        )
    }
  }
  for (const link of evidence.links) {
    const runId =
      link.runId ??
      (link.executionId ? executionRuns.get(link.executionId) : undefined)
    if (!runId) continue
    if (link.kind === 'pull-request') {
      add(
        runId,
        link.executionId,
        'pr-opened',
        link.createdAt,
        'development-link',
        link.id,
        link.url
      )
      if (link.state === 'merged')
        add(
          runId,
          link.executionId,
          'pr-merged',
          link.updatedAt,
          'development-link',
          link.id,
          link.url
        )
    }
    if (link.kind === 'deploy' && link.state === 'succeeded')
      add(
        runId,
        link.executionId,
        'deployed',
        link.updatedAt,
        'development-link',
        link.id,
        link.url
      )
  }
  for (const [key, milestones] of result) {
    const seen = new Set<RunMilestone['kind']>()
    result.set(
      key,
      milestones
        .sort(
          (a, b) =>
            a.at - b.at ||
            a.kind.localeCompare(b.kind) ||
            a.source.id.localeCompare(b.source.id)
        )
        .filter((milestone) => {
          if (seen.has(milestone.kind)) return false
          seen.add(milestone.kind)
          return true
        })
    )
  }
  return result
}

/** Internal tenant-scoped batch read; callers authorize access to these Runs. */
export async function readRunMilestones(
  tenantId: string,
  runIds: string[],
  transaction?: Prisma.TransactionClient
) {
  if (!runIds.length) return new Map<string, RunMilestone[]>()
  const organizationId = await resolveOrganizationId(tenantId)
  if (!organizationId) return new Map<string, RunMilestone[]>()
  const [tasks, executions, reports] = await Promise.all([
    listRunPlanEvidence(tenantId, runIds, transaction),
    listRunExecutionEvidence(tenantId, runIds, transaction),
    listRunReportEvidence(tenantId, runIds, transaction),
  ])
  const links = await listRunDevelopmentEvidence(
    tenantId,
    runIds,
    executions.map((execution) => execution.id),
    transaction
  )
  return deriveRunMilestones(organizationId, runIds, {
    tasks,
    executions,
    reports,
    links,
  })
}
