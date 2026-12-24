import {
  homeDashboardSchema,
  type CompletedScope,
  type CompletedScopeOption,
  type RecentlyCompleted,
  type HomeDashboard,
  type HomeDashboardQuery,
} from '@876/projects/contracts'
import {
  projectIdentitySchema,
  resolveProjectIdentity,
  storedProjectIdentitySchema,
} from '@876/projects/project-identity'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { getLogger } from '../../platform/logger.js'
import { providers } from '../../providers/index.js'
import { listModels } from '../ai-catalog/index.js'
import { list as listIssues } from '../issues/index.js'
import { list as listProjects } from '../projects/index.js'
import { listMyWorkTeamScope } from '../teams/index.js'
import {
  resolveClosingModel,
  type CloserCatalog,
  type ClosingPerson,
} from './home-dashboard.closed-feed-actors.js'
import {
  type AccessibleProjectScope,
  canReadSharedScope,
  effectiveTeamPrincipal,
  type KnowledgeActor,
  readableTeamIdsFor,
} from '../software/project-access.js'
import { listWorkflowStates } from '../work-structure/index.js'

import { resolveTenant } from '../tenants/index.js'
import {
  CLOSED_WINDOW_SECONDS,
  readActiveTeams,
  readClosedFeed,
  type ClosedFeedProject,
} from './home-dashboard.closed-feed.repository.js'
import { rollUpCompletedIssues } from './home-dashboard.closed-feed.js'

const ISSUE_LIMIT = 100
const PROJECT_FETCH_LIMIT = 100
const HOME_PROJECT_LIMIT = 5
const WEEK_SECONDS = 7 * 24 * 60 * 60

const log = getLogger('home-dashboard-service')

async function loadCloserCatalog(
  organizationId: string
): Promise<CloserCatalog> {
  try {
    const result = await listModels(organizationId)
    return { models: result.data ?? [] }
  } catch (error) {
    log.warn({ err: error }, 'home_dashboard_catalog_lookup_failed')
    return { models: [] }
  }
}

function completedProject(project: ClosedFeedProject | null) {
  if (!project) return null
  const { id, key, name, manualIdentity, detectedIdentity } = project
  return {
    id,
    key,
    name,
    identity: resolveProjectIdentity(
      storedProjectIdentitySchema.safeParse(manualIdentity).data ?? null,
      projectIdentitySchema.safeParse(detectedIdentity).data ?? null,
      project
    ),
  }
}

async function loadClosingPeople(
  userIds: readonly string[]
): Promise<Map<string, ClosingPerson>> {
  const uniqueIds = [...new Set(userIds)]
  const people = new Map<string, ClosingPerson>()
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

/**
 * The completed-work views a viewer may pick, default first, and the one to
 * read. `null` when the request names a view this viewer is not offered.
 */
async function resolveCompletedView(
  tenantId: string,
  requested: CompletedScope | undefined,
  actor: KnowledgeActor | null | undefined,
  unrestricted: boolean
) {
  const principal = effectiveTeamPrincipal(actor)
  const teams =
    principal?.tenantId === tenantId
      ? await listMyWorkTeamScope(principal)
      : { readable: [], member: [] }

  const teamOption = (
    team: { id: string; name: string },
    placement: CompletedScopeOption['placement']
  ): CompletedScopeOption => ({
    value: `team:${team.id}`,
    label: team.name,
    placement,
  })
  const mine: CompletedScopeOption = {
    value: 'mine',
    label: 'Mine',
    placement: 'tab',
  }
  const myProjects: CompletedScopeOption = {
    value: 'projects',
    label: 'My projects',
    placement: 'overflow',
  }
  const everyone: CompletedScopeOption = {
    value: 'everyone',
    label: 'Everyone',
    placement: unrestricted ? 'tab' : 'overflow',
  }
  const memberTeams = (await readActiveTeams(tenantId, teams.member)).map(
    (team, index) => teamOption(team, index < 2 ? 'tab' : 'overflow')
  )
  const scopes: CompletedScopeOption[] = unrestricted
    ? [everyone, mine, ...memberTeams, myProjects]
    : [
        { value: 'for-you', label: 'For you', placement: 'tab' },
        mine,
        ...memberTeams,
        myProjects,
        everyone,
      ]

  const scope = requested ?? (unrestricted ? 'everyone' : 'for-you')
  if (!scopes.some((option) => option.value === scope)) {
    // A link may name a Team the viewer can read without belonging to it.
    const teamId = scope.startsWith('team:') ? scope.slice('team:'.length) : ''
    if (!teams.readable.includes(teamId)) return null
    const [team] = await readActiveTeams(tenantId, [teamId])
    if (!team) return null
    scopes.push(teamOption(team, 'overflow'))
  }

  return { scope, scopes, memberTeamIds: teams.member }
}

async function loadClosedFeed(
  organizationId: string,
  requested: CompletedScope | undefined,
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
): Promise<ServiceResult<RecentlyCompleted>> {
  const empty = (): ServiceResult<RecentlyCompleted> => ({
    data: {
      windowSeconds: CLOSED_WINDOW_SECONDS,
      scope: requested ?? 'everyone',
      scopes: [],
      counts: { issues: 0, agents: 0, people: 0 },
      rows: [],
    },
    error: null,
  })
  if (!enabled || !access.scope || access.actor?.denied) return empty()

  const tenant = await resolveTenant(organizationId)
  if (!tenant) return empty()

  const view = await resolveCompletedView(
    tenant.id,
    requested,
    access.actor,
    access.scope.unrestricted
  )
  if (!view)
    return { data: null, error: getError('projects/invalid-issue-filter') }
  const { scope, scopes, memberTeamIds } = view

  const { counts, issues } = await readClosedFeed({
    tenantId: tenant.id,
    now,
    scope,
    memberTeamIds,
    // Dashboard's assignee query is not a verified viewer identity.
    userId: access.actor?.userId ?? access.actor?.attestedUserId,
    membershipId: access.actor?.membershipId,
    readableTeamIds,
    ...issueScope,
  })
  const [catalog, people] = await Promise.all([
    issues.some(
      (issue) =>
        issue.launchModelKey ||
        issue.modelKey ||
        issue.canonicalModelKey ||
        issue.rawModelIdentifier
    )
      ? loadCloserCatalog(organizationId)
      : Promise.resolve({ models: [] }),
    // Every person in the feed at once, so each is looked up only once.
    loadClosingPeople(
      issues.flatMap(({ personId, runCreatedByUserId }) =>
        [personId, runCreatedByUserId].filter((id): id is string => Boolean(id))
      )
    ),
  ])
  const rows = rollUpCompletedIssues(
    issues.map((row) => {
      const { id, identifier, title, completedAt, goal, team } = row
      return {
        issue: { id, identifier, title, completedAt },
        project: completedProject(row.project),
        goal,
        team,
        person: (row.personId && people.get(row.personId)) || null,
        runCreator:
          (row.runCreatedByUserId && people.get(row.runCreatedByUserId)) ||
          null,
        model: row.personId ? null : resolveClosingModel(row, catalog.models),
      }
    })
  )
  return {
    data: {
      windowSeconds: CLOSED_WINDOW_SECONDS,
      scope,
      scopes,
      counts,
      rows,
    },
    error: null,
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

  const [
    issuesResult,
    mineResult,
    projectsResult,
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
      loadClosedFeed(
        organizationId,
        query.completedScope,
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
  if (recentlyCompleted.error)
    return { data: null, error: recentlyCompleted.error }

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
      recentlyCompleted: recentlyCompleted.data,
    }),
    error: null,
  }
}
