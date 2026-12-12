import {
  homeDashboardSchema,
  type CompletedScope,
  type RecentlyCompleted,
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
  resolveModel,
  resolveHarness,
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

import { resolveTenant } from '../tenants/index.js'
import {
  CLOSED_WINDOW_SECONDS,
  readClosedFeed,
} from './home-dashboard.closed-feed.repository.js'
import { rollUpClosedIssues } from './home-dashboard.closed-feed.js'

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
  userIds: readonly string[],
  allowEmailFallback = true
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
          (allowEmailFallback ? result.data.email?.trim() : null) ||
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

async function loadClosedFeed(
  organizationId: string,
  scope: CompletedScope,
  enabled: boolean,
  access: {
    actor?: KnowledgeActor | null
    scope?: AccessibleProjectScope | null
  },
  readableTeamIds: readonly string[] | undefined,
  issueScope:
    | { readableProjectIds: string[]; allowUnassignedWorkspace: boolean }
    | undefined,
  now: number
): Promise<RecentlyCompleted> {
  const empty = {
    windowSeconds: CLOSED_WINDOW_SECONDS,
    scope,
    counts: { total: 0, agents: 0, people: 0 },
    rows: [],
  } as const
  if (!enabled || !access.scope || access.actor?.denied)
    return { ...empty, rows: [] }

  const tenant = await resolveTenant(organizationId)
  if (!tenant) return { ...empty, rows: [] }

  const { counts, issues } = await readClosedFeed({
    tenantId: tenant.id,
    now,
    scope,
    // Dashboard's assignee query is not a verified viewer identity.
    userId: access.actor?.userId ?? access.actor?.attestedUserId,
    membershipId: access.actor?.membershipId,
    readableTeamIds,
    ...issueScope,
  })
  const [catalog, people] = await Promise.all([
    issues.some(
      (issue) =>
        issue.modelKey || issue.canonicalModelKey || issue.rawModelIdentifier
    )
      ? loadRecentWorkCatalog(organizationId)
      : Promise.resolve({ models: [], harnesses: [] }),
    loadRecentWorkPeople(
      issues.flatMap(({ personId }) => (personId ? [personId] : [])),
      false
    ),
  ])
  return {
    windowSeconds: CLOSED_WINDOW_SECONDS,
    scope,
    counts,
    rows: rollUpClosedIssues(
      issues.map((row) => {
        const { id, identifier, title, completedAt, project, personId } = row
        const person = personId ? people.get(personId) : undefined
        const model = personId ? null : resolveModel(row, catalog.models)
        const actor = person
          ? { kind: 'person' as const, ...person }
          : model
            ? {
                kind: 'agent' as const,
                model,
                harness: resolveHarness(row.harnessKey, catalog.harnesses),
              }
            : null
        return { issue: { id, identifier, title, completedAt }, actor, project }
      })
    ),
  }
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

  const now = Math.floor(Date.now() / 1000)
  const completedScope = query.completedScope ?? 'everyone'

  const [
    issuesResult,
    mineResult,
    projectsResult,
    reportsResult,
    recentlyCompleted,
  ] =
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
      loadClosedFeed(
        organizationId,
        completedScope,
        issuesEnabled,
        access,
        readableTeamIds,
        issueScope,
        now
      ),
    ])

  if (issuesResult.error) return { data: null, error: issuesResult.error }
  if (mineResult.error) return { data: null, error: mineResult.error }
  if (projectsResult.error) return { data: null, error: projectsResult.error }
  if (reportsResult.error) return { data: null, error: reportsResult.error }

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
      recentlyCompleted,
      recentWork: buildRecentWork(reportsResult.data, RECENT_WORK_LIMIT, {
        catalog: recentWorkCatalog,
        people: recentWorkPeople,
      }),
    }),
    error: null,
  }
}
