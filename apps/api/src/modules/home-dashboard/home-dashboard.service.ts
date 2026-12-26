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
import { sharedCached } from '../../http/shared-cache.js'
import { getLogger } from '../../platform/logger.js'
import { providers } from '../../providers/index.js'
import { listModelNames } from '../ai-catalog/index.js'
import { loadTeamAccess, type TeamAccess } from '../teams/index.js'
import {
  resolveClosingModel,
  type CloserCatalog,
  type ClosingPerson,
} from './home-dashboard.closed-feed-actors.js'
import {
  type AccessibleProjectScope,
  canReadSharedScope,
  effectiveTeamPrincipal,
  hiddenProjectIds,
  isEffectiveAdmin,
  isPlainService,
  type KnowledgeActor,
} from '../software/project-access.js'

import { resolveTenant } from '../tenants/index.js'
import {
  CLOSED_WINDOW_SECONDS,
  QUIET_WINDOW_SECONDS,
  readClosedFeed,
  type ClosedFeedData,
  type ClosedFeedProject,
} from './home-dashboard.closed-feed.repository.js'
import {
  closedSince,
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
import {
  HOME_ISSUE_LIMIT,
  readHomeLists,
  type HomeIssueRow,
  type HomeProjectRow,
} from './home-dashboard.lists.repository.js'

const HOME_PROJECT_LIMIT = 5
const WEEK_SECONDS = 7 * 24 * 60 * 60
/** Fewer rows than this in a day widens the completed card to a week. */
const QUIET_DAY_ROWS = 3
/** A person's name and picture may be this old. */
const PERSON_TTL_MS = 5 * 60_000
const PRIORITY_ORDER: Record<string, number> = {
  urgent: 1,
  high: 2,
  medium: 3,
  low: 4,
  none: 5,
}

const log = getLogger('home-dashboard-service')

async function loadCloserCatalog(
  organizationId: string
): Promise<CloserCatalog> {
  try {
    const result = await listModelNames(organizationId)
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
  // The identity service has no read by a list of ids: one call for each
  // person, all together, and none for a person read in the last minutes.
  await Promise.all(
    uniqueIds.map(async (userId) => {
      try {
        const person = await sharedCached(
          'home-closing-person',
          userId,
          PERSON_TTL_MS,
          () => retrievePerson(client, userId),
          (found) => found !== null
        )
        if (person) people.set(userId, person)
      } catch (error) {
        log.warn({ err: error, userId }, 'home_dashboard_person_lookup_failed')
      }
    })
  )
  return people
}

async function retrievePerson(
  client: ReturnType<typeof providers.identity.createHostPlatformClient>,
  userId: string
): Promise<ClosingPerson | null> {
  const result = await client.users.retrieve({ id: userId })
  if (result.error || !result.data) return null
  const name = [result.data.first_name, result.data.last_name]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(' ')
  if (!name) return null
  return { userId, name, avatar: result.data.avatar?.trim() || null }
}

/**
 * The completed-work views a viewer may pick, default first, and the one to
 * read. `null` when the request names a view this viewer is not offered.
 */
function resolveCompletedView(
  requested: CompletedScope | undefined,
  unrestricted: boolean,
  teamAccess: TeamAccess | undefined
) {
  const teams: Pick<TeamAccess, 'readable' | 'member' | 'activeTeams'> =
    teamAccess ?? { readable: [], member: [], activeTeams: [] }
  const activeTeams = (teamIds: readonly string[]) =>
    teams.activeTeams.filter((team) => teamIds.includes(team.id))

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
  const memberTeams = activeTeams(teams.member).map((team, index) =>
    teamOption(team, index < 2 ? 'tab' : 'overflow')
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
    const [team] = activeTeams([teamId])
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
  tenantId: string | undefined,
  requested: CompletedScope | undefined,
  modules: readonly string[],
  access: {
    actor?: KnowledgeActor | null
    scope?: AccessibleProjectScope | null
  },
  teamAccess: TeamAccess | undefined,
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
  if (!tenantId) return empty()

  const view = resolveCompletedView(
    requested,
    access.scope.unrestricted,
    teamAccess
  )
  if (!view)
    return { data: null, error: getError('projects/invalid-issue-filter') }
  const { scope, scopes, memberTeamIds } = view

  const limits = {
    tenantId,
    now,
    scope,
    memberTeamIds,
    // Dashboard's assignee query is not a verified viewer identity.
    userId: access.actor?.userId ?? access.actor?.attestedUserId,
    membershipId: access.actor?.membershipId,
    readableTeamIds,
    ...issueScope,
  }
  // Everything is read once for the wider window and cut to the day, so a
  // quiet day costs no further step. Releases have no module of their own:
  // their list is gated by `projects`.
  const [week, weekHighlights] = await Promise.all([
    readClosedFeed({ ...limits, windowSeconds: QUIET_WINDOW_SECONDS }),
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
  let feed = closedSince(week, now - CLOSED_WINDOW_SECONDS)
  let highlights: CompletedHighlights = {
    goals: weekHighlights.goals.filter(inDay),
    releases: weekHighlights.releases.filter(inDay),
  }
  if (
    completedRows(feed.issues, highlights, NO_LOOKUPS).length < QUIET_DAY_ROWS
  ) {
    windowSeconds = QUIET_WINDOW_SECONDS
    feed = week
    highlights = weekHighlights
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

function byPriority(a: HomeIssueRow, b: HomeIssueRow) {
  return (
    (PRIORITY_ORDER[a.priority] ?? 6) - (PRIORITY_ORDER[b.priority] ?? 6) ||
    b.updatedAt - a.updatedAt
  )
}

function homeProjects(rows: HomeProjectRow[]) {
  return rows
    .map((row) => ({
      id: row.id,
      key: row.key,
      name: row.name,
      // An invalid stored identity fails the read, as in the Project list.
      identity: resolveProjectIdentity(
        row.manualIdentity == null
          ? null
          : storedProjectIdentitySchema.parse(row.manualIdentity),
        row.detectedIdentity == null
          ? null
          : projectIdentitySchema.parse(row.detectedIdentity),
        row
      ),
      status: row.status,
      targetDate: row.targetDate,
      updatedAt: row.updatedAt,
    }))
    .filter((project) => !['completed', 'canceled'].includes(project.status))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, HOME_PROJECT_LIMIT)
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

  const tenant = await resolveTenant(organizationId)
  if (!tenant && (issuesEnabled || projectsEnabled))
    return { data: null, error: getError('projects/tenant-not-found') }

  const { actor, scope } = access
  const restricted = Boolean(scope && !scope.unrestricted)
  const principal = effectiveTeamPrincipal(actor)
  // The access check already read the Team rules when the scope needed them.
  const teamAccess =
    principal && principal.tenantId === tenant?.id
      ? (scope?.teamAccess ?? loadTeamAccess(principal))
      : undefined
  const teams = await teamAccess
  const readableTeamIds =
    !restricted || isEffectiveAdmin(actor) || (actor && isPlainService(actor))
      ? undefined
      : (teams?.readable ?? [])
  const issueScope =
    scope && restricted
      ? {
          readableProjectIds: [...scope.readableIds],
          allowUnassignedWorkspace: canReadSharedScope(actor),
        }
      : undefined

  const actorUserId = actor?.userId ?? actor?.attestedUserId
  const memberUserId = actorUserId ?? query.assigneeUserId

  const now = Math.floor(Date.now() / 1000)

  const readLists = async () => {
    if (!tenant) return null
    return readHomeLists(
      tenant.id,
      issuesEnabled
        ? {
            assignee: query.assigneeUserId,
            readableTeamIds,
            ...issueScope,
            dueBefore: now + WEEK_SECONDS,
          }
        : null,
      projectsEnabled
        ? {
            memberUserId,
            memberMembershipId:
              memberUserId && actorUserId === memberUserId
                ? (actor?.membershipId ?? undefined)
                : undefined,
            excludeIds: actor
              ? (scope?.hiddenIds ?? (await hiddenProjectIds(tenant.id, actor)))
              : [],
          }
        : null
    )
  }
  const [lists, recentlyCompleted] = await Promise.all([
    readLists(),
    loadClosedFeed(
      organizationId,
      tenant?.id,
      query.completedScope,
      modules,
      access,
      teams,
      readableTeamIds,
      issueScope,
      now
    ),
  ])

  if (lists && !lists.hasOpenStates)
    return { data: null, error: getError('projects/workflow-state-not-found') }
  if (recentlyCompleted.error)
    return { data: null, error: recentlyCompleted.error }

  const mine = lists?.mine

  return {
    data: homeDashboardSchema.parse({
      object: 'projects.home-dashboard',
      generatedAt: now,
      summary: {
        mine: mine?.total ?? 0,
        open: lists?.open.total ?? 0,
        dueSoon: lists?.open.dueSoon ?? 0,
      },
      myIssues: [...(mine?.rows ?? [])]
        .sort(byPriority)
        .slice(0, HOME_ISSUE_LIMIT)
        .map((issue) => ({
          ...issue,
          blocked: mine!.blockedIds.has(issue.id),
        })),
      projects: homeProjects(lists?.projects ?? []),
      recentlyCompleted: recentlyCompleted.data,
    }),
    error: null,
  }
}
