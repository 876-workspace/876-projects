import {
  homeDashboardSchema,
  type HomeDashboard,
  type HomeDashboardQuery,
} from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { list as listIssues } from '../issues/index.js'
import { list as listProjects } from '../projects/index.js'
import {
  listActiveWork,
  listExecutionReports,
} from '../delivery/index.js'
import { listWorkflowStates } from '../work-structure/index.js'

const ISSUE_LIMIT = 100
const PROJECT_LIMIT = 100
const ACTIVE_LIMIT = 25
const OUTCOME_LIMIT = 8
const ATTENTION_LIMIT = 10
const WEEK_SECONDS = 7 * 24 * 60 * 60

export async function retrieveHomeDashboard(
  organizationId: string,
  query: HomeDashboardQuery
): Promise<ServiceResult<HomeDashboard>> {
  const workflowResult = await listWorkflowStates(organizationId)
  if (workflowResult.error) return workflowResult

  const openStatusKeys = workflowResult.data
    .filter((state) => !['completed', 'canceled'].includes(state.category))
    .map((state) => state.key)
  const status = openStatusKeys.join(',')
  if (!status) {
    return { data: null, error: getError('projects/workflow-state-not-found') }
  }

  const [issuesResult, mineResult, projectsResult, activeResult, outcomesResult] =
    await Promise.all([
      listIssues(organizationId, { status, limit: ISSUE_LIMIT, order: 'updated' }),
      listIssues(organizationId, {
        status,
        assignee: query.assigneeUserId,
        limit: ISSUE_LIMIT,
        order: 'priority',
      }),
      listProjects(organizationId, { limit: PROJECT_LIMIT }),
      query.includeDelivery
        ? listActiveWork(organizationId, { limit: ACTIVE_LIMIT })
        : Promise.resolve({
            data: { items: [], hasMore: false, totalCount: 0 },
            error: null,
          } as const),
      query.includeDelivery
        ? listExecutionReports(organizationId, {
            status: 'final',
            limit: OUTCOME_LIMIT,
          })
        : Promise.resolve({
            data: { items: [], hasMore: false, totalCount: 0 },
            error: null,
          } as const),
    ])

  if (issuesResult.error) return { data: null, error: issuesResult.error }
  if (mineResult.error) return { data: null, error: mineResult.error }
  if (projectsResult.error) return { data: null, error: projectsResult.error }
  if (activeResult.error) return { data: null, error: activeResult.error }
  if (outcomesResult.error) return { data: null, error: outcomesResult.error }

  const now = Math.floor(Date.now() / 1000)
  const activeWork = activeResult.data.items
  const activeRuns = new Set(
    activeWork.flatMap((work) => (work.run ? [work.run.id] : []))
  )
  const activeExecutions = new Set(
    activeWork.flatMap((work) => [
      ...(work.orchestrator?.status === 'running' ? [work.orchestrator.id] : []),
      ...work.activeExecutions
        .filter((execution) => execution.status === 'running')
        .map((execution) => execution.id),
    ])
  )
  const blockedWork = activeWork.filter(
    (work) => work.blocked || work.taskCounts.blocked > 0
  )
  const verificationFailures = activeWork.filter(
    (work) => work.verification.failed > 0
  )
  const failedReports = outcomesResult.data.items.filter(
    (report) => report.outcome === 'failed'
  )
  const attention = [
    ...blockedWork.map((work) => ({
      id: work.run?.id ?? work.issue.id,
      kind: 'blocked-run' as const,
      issueIdentifier: work.issue.identifier,
      issueTitle: work.issue.title,
      runId: work.run?.id ?? null,
      runNumber: work.run?.number ?? null,
      title: work.run ? `Run #${work.run.number} is blocked` : 'Issue is blocked',
      summary: `${work.taskCounts.blocked || 1} blocked ${work.taskCounts.blocked === 1 ? 'task' : 'tasks'}`,
    })),
    ...verificationFailures.map((work) => ({
      id: `${work.run?.id ?? work.issue.id}:verification`,
      kind: 'verification-failure' as const,
      issueIdentifier: work.issue.identifier,
      issueTitle: work.issue.title,
      runId: work.run?.id ?? null,
      runNumber: work.run?.number ?? null,
      title: 'Verification failed',
      summary: `${work.verification.failed} failed ${work.verification.failed === 1 ? 'check' : 'checks'}`,
    })),
    ...failedReports.map((report) => ({
      id: report.id,
      kind: 'failed-report' as const,
      issueIdentifier: report.issueIdentifier,
      issueTitle: report.title,
      runId: report.runId,
      runNumber: report.runNumber,
      title: 'Execution report failed',
      summary: report.summary,
    })),
  ].slice(0, ATTENTION_LIMIT)
  const liveRunsByProject = new Map<string, Set<string>>()
  const executionsByProject = new Map<string, Set<string>>()
  for (const work of activeWork) {
    if (work.run) {
      const runs = liveRunsByProject.get(work.project.id) ?? new Set<string>()
      runs.add(work.run.id)
      liveRunsByProject.set(work.project.id, runs)
    }
    const executions = executionsByProject.get(work.project.id) ?? new Set<string>()
    if (work.orchestrator?.status === 'running') executions.add(work.orchestrator.id)
    for (const execution of work.activeExecutions) {
      if (execution.status === 'running') executions.add(execution.id)
    }
    executionsByProject.set(work.project.id, executions)
  }
  const openIssues = issuesResult.data.items
  const dueSoon = openIssues.filter(
    (issue) => issue.dueDate !== null && issue.dueDate <= now + WEEK_SECONDS
  ).length
  const projects = projectsResult.data.items
    .filter((project) => !['completed', 'canceled'].includes(project.status))
    .map((project) => ({
      id: project.id,
      key: project.key,
      name: project.name,
      status: project.status,
      targetDate: project.targetDate,
      updatedAt: project.updatedAt,
      liveRunCount: liveRunsByProject.get(project.id)?.size ?? 0,
      activeExecutionCount: executionsByProject.get(project.id)?.size ?? 0,
    }))
    .sort(
      (a, b) =>
        b.liveRunCount - a.liveRunCount || b.updatedAt - a.updatedAt
    )
    .slice(0, 8)

  return {
    data: homeDashboardSchema.parse({
      object: 'projects.home-dashboard',
      generatedAt: now,
      summary: {
        mine: mineResult.data.totalCount ?? mineResult.data.items.length,
        open: issuesResult.data.totalCount ?? openIssues.length,
        activeRuns: activeRuns.size,
        activeExecutions: activeExecutions.size,
        blockedRuns: blockedWork.length,
        verifyingRuns: activeWork.filter((work) => work.run?.status === 'verifying').length,
        dueSoon,
      },
      activeWork,
      activeWorkHasMore: activeResult.data.hasMore,
      attention,
      myIssues: mineResult.data.items.map((issue) => ({
        id: issue.id,
        identifier: issue.identifier,
        title: issue.title,
        status: issue.status,
        priority: issue.priority,
        dueDate: issue.dueDate,
        startedAt: issue.startedAt,
        updatedAt: issue.updatedAt,
        blocked: issue.blocked,
      })),
      projects,
      recentOutcomes: outcomesResult.data.items,
    }),
    error: null,
  }
}
