import {
  deriveIssueDeliveryProjection,
  type IssueDeliveryProjection,
} from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import * as developmentLinks from '../development-links/index.js'
import * as issues from '../issues/index.js'
import * as runTaskService from '../run-tasks/index.js'
import * as tenants from '../tenants/index.js'
import * as repository from './delivery.repository.js'
import {
  requireDeliveryEnabled,
  type ServiceResult,
} from './delivery.service.js'

async function resolveEnabledIssue(organizationId: string, issueRef: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { tenant: null, error: getError('projects/tenant-not-found') }
  const disabled = await requireDeliveryEnabled(tenant.id)
  if (disabled !== null) return { tenant: null, error: disabled }
  const issueResult = await issues.retrieve(organizationId, issueRef)
  if (issueResult.error !== null || issueResult.data === null)
    return { tenant: null, error: getError('projects/issue-not-found') }
  return { tenant, issue: issueResult.data, error: null }
}

/**
 * Read-only delivery projection for one issue. Aggregates durable evidence
 * (runs, pull-request links, checks, tasks, criteria, reports) and derives
 * delivery state, drift, and an advisory transition. It never mutates
 * workflow state; commits stay empty until the commit store lands.
 */
export async function getIssueDeliveryProjection(
  organizationId: string,
  issueRef: string
): Promise<ServiceResult<IssueDeliveryProjection>> {
  const resolved = await resolveEnabledIssue(organizationId, issueRef)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const { tenant, issue } = resolved
  if (!tenant || !issue)
    return { data: null, error: getError('projects/issue-not-found') }

  const [runs, linksResult, tasksResult, criteria] = await Promise.all([
    repository.listRunsByIssue(tenant.id, issue.id),
    developmentLinks.list(organizationId, issue.id),
    runTaskService.listIssueTasks(organizationId, issue.id),
    repository.listCriteriaByIssue(tenant.id, issue.id),
  ])
  if (linksResult.error !== null)
    return { data: null, error: linksResult.error }
  if (tasksResult.error !== null)
    return { data: null, error: tasksResult.error }
  if (linksResult.data === null || tasksResult.data === null)
    return { data: null, error: getError('projects/issue-not-found') }

  const perRun = await Promise.all(
    runs.map(async (run) => {
      const [checks, executions, reports] = await Promise.all([
        repository.listChecksByRun(tenant.id, run.id),
        repository.listExecutionsByRun(tenant.id, run.id),
        repository.listCompletionReportsByRun(tenant.id, run.id),
      ])
      return { run, checks, executions, reports }
    })
  )

  const projection = deriveIssueDeliveryProjection({
    issueId: issue.id,
    identifier: issue.identifier,
    workflowState: issue.status,
    runs: runs.map((run) => ({
      id: run.id,
      status: run.status,
      targets: [...run.targets],
    })),
    pullRequests: (linksResult.data ?? [])
      .filter((link) => link.kind === 'pull-request')
      .map((link) => ({ url: link.url, state: link.state })),
    checks: perRun.flatMap(({ checks }) =>
      checks.map((check) => ({ name: check.name, status: check.status }))
    ),
    tasks: (tasksResult.data ?? []).map((task) => ({ status: task.status })),
    criteria: criteria.map((criterion) => ({ status: criterion.status })),
    reportsPresent: perRun.some(({ reports }) =>
      reports.some((report) => report.status === 'final')
    ),
    executionsPerRun: perRun.map(({ run, executions }) => ({
      runId: run.id,
      count: executions.length,
    })),
    commits: [],
    attributedShas: [],
  })

  return { data: projection, error: null }
}
