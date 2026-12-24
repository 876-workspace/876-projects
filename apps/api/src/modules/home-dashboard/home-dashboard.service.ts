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
  QUIET_WINDOW_SECONDS,
  readActiveTeams,
  readClosedFeed,
  type ClosedFeedData,
  type ClosedFeedProject,
} from './home-dashboard.closed-feed.repository.js'
import {
  composeCompletedRows,
  goalRow,
  releaseRow,
  type CompletedClose,
} from './home-dashboard.closed-feed.js'
import {
  readCompletedHighlights,
  type CompletedHighlights,
  type GoalCloseRow,
} from './home-dashboard.completed-highlights.repository.js'

const ISSUE_LIMIT = 100
const PROJECT_FETCH_LIMIT = 100
const HOME_PROJECT_LIMIT = 5
const WEEK_SECONDS = 7 * 24 * 60 * 60
/** Fewer rows than this in a day widens the completed card to a week. */
const QUIET_DAY_ROWS = 3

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

type ClosingLookups = {
  people: Map<string, ClosingPerson>
  models: CloserCatalog['models']
}

/** The rows are grouped the same with or without names, so counting needs none. */
const NO_LOOKUPS: ClosingLookups = { people: new Map(), models: [] }

function completedClose(
  row: GoalCloseRow,
  { people, models }: ClosingLookups
): Omit<CompletedClose, 'project' | 'goal' | 'team'> {
  const { id, identifier, title, completedAt } = row
  return {
    issue: { id, identifier, title, completedAt },
    person: (row.personId && people.get(row.personId)) || null,
    runCreator:
      (row.runCreatedByUserId && people.get(row.runCreatedByUserId)) || null,
    model: row.personId ? null : resolveClosingModel(row, models),
  }
}

function completedRows(
  issues: ClosedFeedData['issues'],
  { goals, releases }: CompletedHighlights,
  lookups: ClosingLookups
) {
  return composeCompletedRows(
    issues.map((row) => ({
      ...completedClose(row, lookups),
      project: completedProject(row.project),
      goal: row.goal,
      team: row.team,
    })),
    [
      ...goals.map((goal) => {
        const ref = { id: goal.id, key: goal.key, name: goal.name }
        const project = completedProject(goal.project)
        return goalRow(
          {
            ref,
            completedAt: goal.completedAt,
            project,
            team: goal.team,
          },
          goal.issues.map((row) => ({
            ...completedClose(row, lookups),
            project,
            goal: ref,
            team: goal.team,
          }))
        )
      }),
      ...releases.map((release) =>
        releaseRow({
          id: release.id,
          name: release.name,
          version: release.version,
          completedAt: release.completedAt,
          project: completedProject(release.project),
          person:
            (release.personId && lookups.people.get(release.personId)) || null,
        })
      ),
    ]
  )
}

/** Names and models for everything the rows may show, each looked up once. */
async function loadClosingLookups(
  organizationId: string,
  issues: ClosedFeedData['issues'],
  { goals, releases }: CompletedHighlights
): Promise<ClosingLookups> {
  const closes: GoalCloseRow[] = [
    ...issues,
    ...goals.flatMap((goal) => goal.issues),
  ]
  const [catalog, people] = await Promise.all([
    closes.some(
      (close) =>
        close.launchModelKey ||
        close.modelKey ||
        close.canonicalModelKey ||
        close.rawModelIdentifier
    )
      ? loadCloserCatalog(organizationId)
      : Promise.resolve({ models: [] }),
    loadClosingPeople(
      [
        ...closes.flatMap((close) => [
          close.personId,
          close.runCreatedByUserId,
        ]),
        ...releases.map((release) => release.personId),
      ].filter((id): id is string => Boolean(id))
    ),
  ])
  return { people, models: catalog.models }
}

async function loadClosedFeed(
  organizationId: string,
  requested: CompletedScope | undefined,
  modules: readonly string[],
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
      counts: { issues: 0, goals: 0, releases: 0, agents: 0, people: 0 },
      rows: [],
    },
    error: null,
  })
  if (!modules.includes('issues') || !access.scope || access.actor?.denied)
    return empty()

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

  const limits = {
    tenantId: tenant.id,
    now,
    scope,
    memberTeamIds,
    // Dashboard's assignee query is not a verified viewer identity.
    userId: access.actor?.userId ?? access.actor?.attestedUserId,
    membershipId: access.actor?.membershipId,
    readableTeamIds,
    ...issueScope,
  }
  // Goals and releases are read once for the wider window and cut to the day,
  // so a quiet day costs one more query. Releases have no module of their own:
  // their list is gated by `projects`.
  const [day, week] = await Promise.all([
    readClosedFeed(limits),
    readCompletedHighlights(
      { ...limits, windowSeconds: QUIET_WINDOW_SECONDS },
      {
        goals: modules.includes('goals'),
        releases: modules.includes('projects'),
      }
    ),
  ])
  const inDay = ({ completedAt }: { completedAt: number }) =>
    completedAt > now - CLOSED_WINDOW_SECONDS

  let windowSeconds: RecentlyCompleted['windowSeconds'] = CLOSED_WINDOW_SECONDS
  let feed = day
  let highlights: CompletedHighlights = {
    goals: week.goals.filter(inDay),
    releases: week.releases.filter(inDay),
  }
  if (
    completedRows(feed.issues, highlights, NO_LOOKUPS).length < QUIET_DAY_ROWS
  ) {
    windowSeconds = QUIET_WINDOW_SECONDS
    feed = await readClosedFeed({ ...limits, windowSeconds })
    highlights = week
  }

  const lookups = await loadClosingLookups(
    organizationId,
    feed.issues,
    highlights
  )
  return {
    data: {
      windowSeconds,
      scope,
      scopes,
      counts: {
        ...feed.counts,
        goals: highlights.goals.length,
        releases: highlights.releases.length,
      },
      rows: completedRows(feed.issues, highlights, lookups),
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
        modules,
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
