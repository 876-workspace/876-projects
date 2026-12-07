import {
  homeDashboardSchema,
  type HomeDashboard,
  type HomeDashboardQuery,
} from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { getLogger } from '../../platform/logger.js'
import { providers } from '../../providers/index.js'
import { listHarnesses, listModels } from '../ai-catalog/index.js'
import { list as listIssues } from '../issues/index.js'
import { list as listProjects } from '../projects/index.js'
import { listRecentFinishedWork } from '../delivery/index.js'
import {
  buildRecentWork,
  personUserIdOf,
  selectCompletedRecentWork,
  type RecentWorkCatalog,
  type RecentWorkPerson,
} from './home-dashboard.recent-work.js'
import {
  type AccessibleProjectScope,
  canReadSharedScope,
  type KnowledgeActor,
  readableTeamIdsFor,
} from '../software/project-access.js'
import { listWorkflowStates } from '../work-structure/index.js'

const ISSUE_LIMIT = 100
const PROJECT_FETCH_LIMIT = 100
const HOME_PROJECT_LIMIT = 5
const RECENT_WORK_LIMIT = 6
const FINISHED_WINDOW = 40
const WEEK_SECONDS = 7 * 24 * 60 * 60

const log = getLogger('home-dashboard-service')

async function loadRecentWorkCatalog(
  organizationId: string
): Promise<RecentWorkCatalog> {
  try {
    const [modelsResult, harnessesResult] = await Promise.all([
      listModels(organizationId),
      listHarnesses(organizationId),
    ])
    return {
      models: modelsResult.data ?? [],
      harnesses: harnessesResult.data ?? [],
    }
  } catch (error) {
    log.warn({ err: error }, 'home_dashboard_catalog_lookup_failed')
    return { models: [], harnesses: [] }
  }
}

async function loadRecentWorkPeople(
  userIds: readonly string[]
): Promise<Map<string, RecentWorkPerson>> {
  const uniqueIds = [...new Set(userIds)]
  const people = new Map<string, RecentWorkPerson>()
  if (uniqueIds.length === 0) return people
  let client: ReturnType<typeof providers.identity.createHostPlatformClient>
  try {
    client = providers.identity.createHostPlatformClient()
  } catch (error) {
    log.warn({ err: error }, 'home_dashboard_people_client_unavailable')
    return people
  }
  await Promise.all(
    uniqueIds.map(async (userId) => {
      try {
        const result = await client.users.retrieve({ id: userId })
        if (result.error || !result.data) return
        const name =
          [result.data.first_name, result.data.last_name]
            .map((part) => part?.trim())
            .filter(Boolean)
            .join(' ') ||
          result.data.email?.trim() ||
          ''
        if (!name) return
        people.set(userId, {
          userId,
          name,
          avatar: result.data.avatar?.trim() || null,
        })
      } catch (error) {
        log.warn({ err: error, userId }, 'home_dashboard_person_lookup_failed')
      }
    })
  )
  return people
}

export async function retrieveHomeDashboard(
  organizationId: string,
  query: HomeDashboardQuery,
  modules: readonly string[],
  access: {
    actor?: KnowledgeActor | null
    scope?: AccessibleProjectScope | null
  } = {}
): Promise<ServiceResult<HomeDashboard>> {
  const issuesEnabled = modules.includes('issues')
  const projectsEnabled = modules.includes('projects')

  let statusIds = ''
  if (issuesEnabled) {
    const workflowResult = await listWorkflowStates(organizationId)
    if (workflowResult.error) return workflowResult

    const openStatusIds = workflowResult.data
      .filter((state) => !['completed', 'canceled'].includes(state.category))
      .map((state) => state.id)
    statusIds = openStatusIds.join(',')
    if (!statusIds) {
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

  const scope = access.scope
  const readableTeamIds =
    scope && !scope.unrestricted
      ? await readableTeamIdsFor(access.actor)
      : undefined
  const issueScope =
    scope && !scope.unrestricted
      ? {
          readableProjectIds: [...scope.readableIds],
          allowUnassignedWorkspace: canReadSharedScope(access.actor),
        }
      : undefined

  const memberUserId =
    access.actor?.userId ?? access.actor?.attestedUserId ?? query.assigneeUserId

  const [issuesResult, mineResult, projectsResult, reportsResult] =
    await Promise.all([
      issuesEnabled
        ? listIssues(
            organizationId,
            {
              status_ids: statusIds,
              limit: ISSUE_LIMIT,
              order: 'updated',
            },
            readableTeamIds,
            issueScope ?? {}
          )
        : Promise.resolve(emptyIssues),
      issuesEnabled
        ? listIssues(
            organizationId,
            {
              status_ids: statusIds,
              assignee: query.assigneeUserId,
              limit: ISSUE_LIMIT,
              order: 'priority',
            },
            readableTeamIds,
            issueScope ?? {}
          )
        : Promise.resolve(emptyIssues),
      projectsEnabled
        ? listProjects(
            organizationId,
            { limit: PROJECT_FETCH_LIMIT, memberUserId },
            access.actor ?? undefined
          )
        : Promise.resolve(emptyProjects),
      query.includeDelivery
        ? listRecentFinishedWork(organizationId, {
            limit: FINISHED_WINDOW,
          })
        : Promise.resolve({ data: [], error: null } as const),
    ])

  if (issuesResult.error) return { data: null, error: issuesResult.error }
  if (mineResult.error) return { data: null, error: mineResult.error }
  if (projectsResult.error) return { data: null, error: projectsResult.error }
  if (reportsResult.error) return { data: null, error: reportsResult.error }

  const now = Math.floor(Date.now() / 1000)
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
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, HOME_PROJECT_LIMIT)

  const selectedRecentWork = selectCompletedRecentWork(
    reportsResult.data,
    RECENT_WORK_LIMIT
  )
  const [recentWorkCatalog, recentWorkPeople] = selectedRecentWork.length
    ? await Promise.all([
        loadRecentWorkCatalog(organizationId),
        loadRecentWorkPeople(
          selectedRecentWork
            .map(({ work }) => personUserIdOf(work))
            .filter((userId): userId is string => userId !== null)
        ),
      ])
    : [{ models: [], harnesses: [] }, new Map<string, RecentWorkPerson>()]

  return {
    data: homeDashboardSchema.parse({
      object: 'projects.home-dashboard',
      generatedAt: now,
      summary: {
        mine: mineResult.data.totalCount ?? mineResult.data.items.length,
        open: issuesResult.data.totalCount ?? openIssues.length,
        dueSoon,
      },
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
      recentWork: buildRecentWork(reportsResult.data, RECENT_WORK_LIMIT, {
        catalog: recentWorkCatalog,
        people: recentWorkPeople,
      }),
    }),
    error: null,
  }
}
