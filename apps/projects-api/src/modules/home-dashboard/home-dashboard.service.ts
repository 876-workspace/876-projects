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
  listActiveDeliveryScopes,
  listExecutionReports,
} from '../delivery/index.js'
import { listWorkflowStates } from '../work-structure/index.js'

const ISSUE_LIMIT = 100
const PROJECT_LIMIT = 100
const ACTIVE_LIMIT = 100
const REPORTS_LIMIT = 8
const WEEK_SECONDS = 7 * 24 * 60 * 60

export async function retrieveHomeDashboard(
  organizationId: string,
  query: HomeDashboardQuery,
  modules: readonly string[]
): Promise<ServiceResult<HomeDashboard>> {
  const issuesEnabled = modules.includes('issues')
  const projectsEnabled = modules.includes('projects')

  let status = ''
  if (issuesEnabled) {
    const workflowResult = await listWorkflowStates(organizationId)
    if (workflowResult.error) return workflowResult

    const openStatusKeys = workflowResult.data
      .filter((state) => !['completed', 'canceled'].includes(state.category))
      .map((state) => state.key)
    status = openStatusKeys.join(',')
    if (!status) {
      return {
        data: null,
        error: getError('projects/workflow-state-not-found'),
      }
    }
  }

  const emptyIssues = {
    data: { items: [], hasMore: false, totalCount: 0 },
    error: null,
  } as const
  const emptyProjects = {
    data: { items: [], hasMore: false, totalCount: 0 },
    error: null,
  } as const

  const [
    issuesResult,
    mineResult,
    projectsResult,
    activeResult,
    reportsResult,
  ] = await Promise.all([
    issuesEnabled
      ? listIssues(organizationId, {
          status,
          limit: ISSUE_LIMIT,
          order: 'updated',
        })
      : Promise.resolve(emptyIssues),
    issuesEnabled
      ? listIssues(organizationId, {
          status,
          assignee: query.assigneeUserId,
          limit: ISSUE_LIMIT,
          order: 'priority',
        })
      : Promise.resolve(emptyIssues),
    projectsEnabled
      ? listProjects(organizationId, { limit: PROJECT_LIMIT })
      : Promise.resolve(emptyProjects),
    query.includeDelivery
      ? listActiveDeliveryScopes(organizationId, { limit: ACTIVE_LIMIT })
      : Promise.resolve({
          data: { items: [], hasMore: false, totalCount: 0 },
          error: null,
        } as const),
    query.includeDelivery
      ? listExecutionReports(organizationId, {
          status: 'final',
          limit: REPORTS_LIMIT,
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
  if (reportsResult.error) return { data: null, error: reportsResult.error }

  const now = Math.floor(Date.now() / 1000)
  const scopes = activeResult.data.items
  const visibleScopes = scopes.filter(
    (scope) => scope.lifecycle?.state !== 'needs-attention'
  )
  const homeScopes = visibleScopes
    .filter((scope) => scope.lifecycle?.state !== 'completed-recently')
    .slice(0, 4)
  const completed = visibleScopes.find(
    (scope) => scope.lifecycle?.state === 'completed-recently'
  )
  if (completed) homeScopes.push(completed)
  const activeWork = homeScopes.flatMap((scope) => scope.currentWork)
  const liveNow = activeWork.filter((work) => work.presence?.state === 'live')
  const activeRuns = new Set(
    liveNow.flatMap((work) => (work.run ? [work.run.id] : []))
  )
  const activeExecutions = new Set(
    liveNow.flatMap((work) => [
      ...(work.orchestrator?.presence?.state === 'live'
        ? [work.orchestrator.id]
        : []),
      ...work.activeExecutions
        .filter(
          (execution) =>
            execution.status === 'running' &&
            execution.presence?.state === 'live'
        )
        .map((execution) => execution.id),
    ])
  )
  const liveRunsByProject = new Map<string, Set<string>>()
  const executionsByProject = new Map<string, Set<string>>()
  for (const work of liveNow) {
    if (work.run) {
      const runs = liveRunsByProject.get(work.project.id) ?? new Set<string>()
      runs.add(work.run.id)
      liveRunsByProject.set(work.project.id, runs)
    }
    const executions =
      executionsByProject.get(work.project.id) ?? new Set<string>()
    if (work.orchestrator?.presence?.state === 'live')
      executions.add(work.orchestrator.id)
    for (const execution of work.activeExecutions) {
      if (
        execution.status === 'running' &&
        execution.presence?.state === 'live'
      )
        executions.add(execution.id)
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
      identity: project.identity,
      status: project.status,
      targetDate: project.targetDate,
      updatedAt: project.updatedAt,
      liveRunCount: liveRunsByProject.get(project.id)?.size ?? 0,
      activeExecutionCount: executionsByProject.get(project.id)?.size ?? 0,
    }))
    .sort(
      (a, b) => b.liveRunCount - a.liveRunCount || b.updatedAt - a.updatedAt
    )
    .slice(0, 8)

  return {
    data: homeDashboardSchema.parse({
      object: 'projects.home-dashboard',
      generatedAt:
        'generatedAt' in activeResult.data
          ? (activeResult.data.generatedAt ?? now)
          : now,
      summary: {
        mine: mineResult.data.totalCount ?? mineResult.data.items.length,
        open: issuesResult.data.totalCount ?? openIssues.length,
        activeRuns: activeRuns.size,
        activeExecutions: activeExecutions.size,
        dueSoon,
        liveScopes: homeScopes.filter(
          (scope) => scope.lifecycle?.state === 'live'
        ).length,
        liveAgents: homeScopes.reduce(
          (total, scope) => total + scope.presence.liveAgentCount,
          0
        ),
      },
      // Additive compatibility for cached PWA clients; stale work is never admitted.
      liveNow,
      liveNowHasMore: activeResult.data.hasMore,
      liveScopes: homeScopes,
      liveScopesHasMore:
        activeResult.data.hasMore || visibleScopes.length > homeScopes.length,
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
      recentReports: reportsResult.data.items,
    }),
    error: null,
  }
}
