import {
  canDiscoverTeam,
  canJoinTeam,
  canManageTeam,
  canReadTeam,
  canEditIssue,
  canCommentInTeam,
  canCreateTeamIssue as policyCanCreateTeamIssue,
  canMoveIssue as policyCanMoveIssue,
  canDiscoverOwnerlessTeam,
  effectiveRole,
  withoutSource,
  type AccessTeam,
  type HumanPrincipal,
  type CreateTeamInput,
  type UpdateTeamInput,
  type MembershipSource,
  type TeamRole,
  type TeamFlag,
  planTeamHierarchyChange,
  type TeamHierarchyNode,
} from '@876/projects/teams'
import { getError, type ProjectsErrorCode } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { recordProjectEvents } from '../projects/project-activity.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import type { CoreTeamPerson } from '../../platform/team-identity.js'
import {
  listForPrincipal,
  prisma,
  withLockedTeam,
  type TeamTransaction,
} from './teams.repository.js'
import { serializeTeam } from './teams.serializers.js'
import type { TeamEntitlements } from '@876/projects/providers'

export class TeamOperationError extends Error {
  constructor(
    public code: ProjectsErrorCode,
    public details?: Record<string, unknown>
  ) {
    super(getError(code).message)
  }
}
function fail(
  code: ProjectsErrorCode,
  details?: Record<string, unknown>
): never {
  throw new TeamOperationError(code, details)
}
const now = () => toDbUnixSeconds(nowUnixSeconds())
async function audit(
  tx: TeamTransaction,
  p: HumanPrincipal,
  teamId: string,
  type: string,
  payload: Record<string, string | number | boolean | null>
) {
  await tx.teamAuditEvent.create({
    data: {
      id: generateId('teamAuditEvent'),
      tenantId: p.tenantId,
      teamId,
      actorMembershipId: p.membershipId,
      type,
      payload,
      createdAt: now(),
    },
  })
}
type StoredTeam = NonNullable<
  Awaited<ReturnType<TeamTransaction['team']['findFirst']>>
>
/** What the parents of a Team decide about it, read from the root down. */
type Ancestry = { inheritedOwner: boolean; parentReadable: boolean }

const NO_ANCESTRY: Ancestry = { inheritedOwner: false, parentReadable: true }

function hasReadableAncestry(team: StoredTeam) {
  return Boolean(
    team.parentTeamId && team.visibilityUnderPrivateParent !== 'fully_private'
  )
}

/** `sources` is null when the person is not an active member of the parent. */
function throughParent(
  p: HumanPrincipal,
  parent: StoredTeam,
  sources: readonly MembershipSource[] | null,
  above: Ancestry
): Ancestry {
  const directRole = sources ? effectiveRole(sources) : null
  const inheritedOwner = above.inheritedOwner || directRole === 'owner'
  const resolved: AccessTeam = {
    ...parent,
    accessMode: parent.accessMode as AccessTeam['accessMode'],
    nonMemberAccess: parent.nonMemberAccess as AccessTeam['nonMemberAccess'],
    status: parent.status as AccessTeam['status'],
    parentReadable: above.parentReadable,
    role: directRole === 'owner' || inheritedOwner ? 'owner' : directRole,
  }
  return { inheritedOwner, parentReadable: canReadTeam(p, resolved) }
}

/** One Team as the access rules see it for this person. */
function accessTeam(
  team: StoredTeam,
  sources: readonly MembershipSource[],
  above: Ancestry
): AccessTeam {
  const fullyPrivate = team.visibilityUnderPrivateParent === 'fully_private'
  return {
    ...team,
    accessMode: fullyPrivate
      ? 'private'
      : (team.accessMode as AccessTeam['accessMode']),
    nonMemberAccess: team.nonMemberAccess as AccessTeam['nonMemberAccess'],
    status: team.status as AccessTeam['status'],
    parentReadable: fullyPrivate ? true : above.parentReadable,
    role:
      above.inheritedOwner || effectiveRole(sources) === 'owner'
        ? 'owner'
        : effectiveRole(sources),
  }
}

async function access(tx: TeamTransaction, p: HumanPrincipal, teamId: string) {
  const team = await tx.team.findFirst({
    where: { id: teamId, tenantId: p.tenantId },
    include: {
      memberships: {
        where: { membershipId: p.membershipId, status: 'active' },
        include: { sources: true },
      },
    },
  })
  if (!team) return fail('projects/team-not-found')
  let above = NO_ANCESTRY
  if (hasReadableAncestry(team)) {
    const hierarchy = await teamHierarchyMap(tx, p.tenantId)
    for (const parentId of ancestorIds(hierarchy, teamId).reverse()) {
      const parentMember = await tx.teamMembership.findUnique({
        where: {
          teamId_membershipId: {
            teamId: parentId,
            membershipId: p.membershipId,
          },
        },
        include: { sources: true },
      })
      above = throughParent(
        p,
        hierarchy.get(parentId)!,
        parentMember?.status === 'active'
          ? (parentMember.sources as MembershipSource[])
          : null,
        above
      )
    }
  }
  const resolved = accessTeam(
    team,
    (team.memberships[0]?.sources ?? []) as MembershipSource[],
    above
  )
  return { team, resolved }
}

/** Everything one person may do with every Team of their organization. */
export type TeamAccess = {
  /** Undefined for a Team that is not in the organization. */
  canRead(teamId: string): boolean | undefined
  canEdit(teamId: string): boolean | undefined
  /** Active Teams the person may read. */
  readable: string[]
  /** The readable Teams the person has a role in. */
  member: string[]
  /** Active Teams by name, whether or not the person may read them. */
  activeTeams: { id: string; name: string }[]
}

/**
 * The rule of `access` over one read of all Teams and of the person's own
 * memberships, so the reads do not grow with the number of Teams.
 */
export async function loadTeamAccess(p: HumanPrincipal): Promise<TeamAccess> {
  const own = { tenantId: p.tenantId, membershipId: p.membershipId }
  const [teams, memberships, sources] = await Promise.all([
    prisma.team.findMany({
      where: { tenantId: p.tenantId },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    }),
    prisma.teamMembership.findMany({
      where: { ...own, status: 'active' },
      select: { id: true, teamId: true },
    }),
    prisma.teamMembershipSource.findMany({
      where: { tenantId: p.tenantId, teamMembership: own },
    }),
  ])
  const hierarchy = new Map(teams.map((team) => [team.id, team]))
  const sourcesOf = new Map(
    memberships.map((membership) => [
      membership.teamId,
      sources.filter(
        (source) => source.teamMembershipId === membership.id
      ) as MembershipSource[],
    ])
  )
  const resolvedTeams = new Map<string, AccessTeam>()
  function resolve(teamId: string): AccessTeam | undefined {
    const known = resolvedTeams.get(teamId)
    if (known) return known
    const team = hierarchy.get(teamId)
    if (!team) return undefined
    let above = NO_ANCESTRY
    if (hasReadableAncestry(team))
      for (const parentId of ancestorIds(hierarchy, teamId).reverse())
        above = throughParent(
          p,
          hierarchy.get(parentId)!,
          sourcesOf.get(parentId) ?? null,
          above
        )
    const resolved = accessTeam(team, sourcesOf.get(teamId) ?? [], above)
    resolvedTeams.set(teamId, resolved)
    return resolved
  }

  const activeTeams = teams.filter((team) => team.status === 'active')
  const readable: string[] = []
  const member: string[] = []
  for (const team of activeTeams) {
    const resolved = resolve(team.id)!
    if (!canReadTeam(p, resolved)) continue
    readable.push(team.id)
    if (resolved.role) member.push(team.id)
  }
  return {
    canRead(teamId) {
      const team = resolve(teamId)
      return team && canReadTeam(p, team)
    },
    canEdit(teamId) {
      const team = resolve(teamId)
      return (
        team &&
        canEditIssue(
          p,
          { id: '', tenantId: p.tenantId, team },
          nowUnixSeconds()
        )
      )
    },
    readable,
    member,
    activeTeams: activeTeams.map(({ id, name }) => ({ id, name })),
  }
}

async function requireOwner(
  tx: TeamTransaction,
  p: HumanPrincipal,
  id: string
) {
  const data = await access(tx, p, id)
  if (!canManageTeam(p, data.resolved)) return fail('projects/team-not-found')
  return data
}
function validPerson(
  person: CoreTeamPerson | undefined,
  guests: boolean,
  role: TeamRole
) {
  if (!person || !person.projectsAccess || person.status !== 'active')
    return fail('projects/team-member-ineligible')
  if (person.memberType === 'unknown')
    return fail('projects/team-membership-type-unavailable')
  if (person.memberType === 'guest' && (!guests || role === 'owner'))
    return fail('projects/team-member-ineligible')
  return person
}
async function putSource(
  tx: TeamTransaction,
  p: HumanPrincipal,
  teamId: string,
  membershipId: string,
  role: TeamRole
) {
  const timestamp = now()
  const member = await tx.teamMembership.upsert({
    where: { teamId_membershipId: { teamId, membershipId } },
    create: {
      id: generateId('teamMembership'),
      tenantId: p.tenantId,
      teamId,
      membershipId,
      effectiveRole: role,
      status: 'active',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    update: { status: 'active', updatedAt: timestamp },
  })
  await tx.teamMembershipSource.upsert({
    where: {
      teamMembershipId_sourceType_sourceId: {
        teamMembershipId: member.id,
        sourceType: 'direct',
        sourceId: '',
      },
    },
    create: {
      id: generateId('teamMembershipSource'),
      tenantId: member.tenantId,
      teamMembershipId: member.id,
      sourceType: 'direct',
      sourceId: '',
      grantedRole: role,
      createdAt: timestamp,
    },
    update: { grantedRole: role },
  })
  const sources = await tx.teamMembershipSource.findMany({
    where: { teamMembershipId: member.id },
  })
  return tx.teamMembership.update({
    where: { id: member.id },
    data: { effectiveRole: effectiveRole(sources as MembershipSource[])! },
    include: { sources: true },
  })
}
async function teamHierarchyMap(tx: TeamTransaction, tenantId: string) {
  const rows = await tx.team.findMany({ where: { tenantId } })
  return new Map(rows.map((row) => [row.id, row]))
}
function ancestorIds(
  teams: Map<string, { parentTeamId: string | null }>,
  teamId: string
) {
  const ids: string[] = []
  const visited = new Set([teamId])
  let parentId = teams.get(teamId)?.parentTeamId ?? null
  while (parentId) {
    if (visited.has(parentId)) fail('projects/team-hierarchy-cycle')
    visited.add(parentId)
    ids.push(parentId)
    parentId = teams.get(parentId)?.parentTeamId ?? null
  }
  return ids
}
async function syncHierarchyRequirements(
  tx: TeamTransaction,
  tenantId: string,
  childTeamId: string,
  membershipId: string,
  people: readonly CoreTeamPerson[]
) {
  const person = people.find((item) => item.membershipId === membershipId)
  if (!person || person.status !== 'active' || !person.projectsAccess) {
    await removeHierarchyRequirements(tx, tenantId, childTeamId, membershipId)
    return
  }
  if (person.memberType === 'unknown')
    return fail('projects/team-membership-type-unavailable')
  if (person.memberType === 'guest') {
    await removeHierarchyRequirements(tx, tenantId, childTeamId, membershipId)
    return
  }
  const teams = await teamHierarchyMap(tx, tenantId)
  const parents = ancestorIds(teams, childTeamId)
  const timestamp = now()
  for (const parentTeamId of parents) {
    const member = await tx.teamMembership.upsert({
      where: { teamId_membershipId: { teamId: parentTeamId, membershipId } },
      create: {
        id: generateId('teamMembership'),
        tenantId,
        teamId: parentTeamId,
        membershipId,
        effectiveRole: 'member',
        status: 'active',
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      update: { status: 'active', updatedAt: timestamp },
    })
    await tx.teamMembershipSource.upsert({
      where: {
        teamMembershipId_sourceType_sourceId: {
          teamMembershipId: member.id,
          sourceType: 'child_team_requirement',
          sourceId: childTeamId,
        },
      },
      create: {
        id: generateId('teamMembershipSource'),
        tenantId: member.tenantId,
        teamMembershipId: member.id,
        sourceType: 'child_team_requirement',
        sourceId: childTeamId,
        grantedRole: 'member',
        createdAt: timestamp,
      },
      update: { grantedRole: 'member' },
    })
    const sources = await tx.teamMembershipSource.findMany({
      where: { teamMembershipId: member.id },
    })
    await tx.teamMembership.update({
      where: { id: member.id },
      data: {
        effectiveRole: effectiveRole(sources as MembershipSource[]) ?? 'member',
        updatedAt: timestamp,
      },
    })
  }
  const stale = await tx.teamMembershipSource.findMany({
    where: {
      sourceType: 'child_team_requirement',
      sourceId: childTeamId,
      teamMembership: {
        tenantId,
        membershipId,
        ...(parents.length > 0 ? { teamId: { notIn: parents } } : {}),
      },
    },
    include: { teamMembership: { include: { sources: true } } },
  })
  for (const source of stale) {
    await tx.teamMembershipSource.delete({ where: { id: source.id } })
    const remaining = source.teamMembership.sources.filter(
      (item) => item.id !== source.id
    )
    const role = effectiveRole(remaining as MembershipSource[])
    if (role)
      await tx.teamMembership.update({
        where: { id: source.teamMembershipId },
        data: { effectiveRole: role, updatedAt: timestamp },
      })
    else
      await tx.teamMembership.delete({ where: { id: source.teamMembershipId } })
  }
}
async function removeHierarchyRequirements(
  tx: TeamTransaction,
  tenantId: string,
  childTeamId: string,
  membershipId: string
) {
  const rows = await tx.teamMembershipSource.findMany({
    where: {
      sourceType: 'child_team_requirement',
      sourceId: childTeamId,
      teamMembership: { tenantId, membershipId },
    },
    include: { teamMembership: { include: { sources: true } } },
  })
  const timestamp = now()
  for (const source of rows) {
    await tx.teamMembershipSource.delete({ where: { id: source.id } })
    const role = effectiveRole(
      source.teamMembership.sources.filter(
        (item) => item.id !== source.id
      ) as MembershipSource[]
    )
    if (role)
      await tx.teamMembership.update({
        where: { id: source.teamMembershipId },
        data: { effectiveRole: role, updatedAt: timestamp },
      })
    else
      await tx.teamMembership.delete({ where: { id: source.teamMembershipId } })
  }
}
async function activeOwners(
  tx: TeamTransaction,
  teamId: string,
  people: readonly CoreTeamPerson[],
  exclude?: string
) {
  const activeIds = people
    .filter(
      (m) =>
        m.memberType !== 'guest' && m.status === 'active' && m.projectsAccess
    )
    .map((m) => m.membershipId)
  const directIds = activeIds.filter((id) => id !== exclude)
  const directOwners = await tx.teamMembership.count({
    where: {
      teamId,
      status: 'active',
      effectiveRole: 'owner',
      membershipId: { in: directIds },
    },
  })
  if (directOwners > 0) return directOwners
  const { tenantId } = await tx.team.findUniqueOrThrow({
    where: { id: teamId },
    select: { tenantId: true },
  })
  const hierarchy = await teamHierarchyMap(tx, tenantId)
  const current = hierarchy.get(teamId)
  if (current?.visibilityUnderPrivateParent === 'fully_private') return 0
  const effectiveOwnerTeamIds = ancestorIds(hierarchy, teamId)
  return tx.teamMembership.count({
    where: {
      teamId: { in: effectiveOwnerTeamIds },
      status: 'active',
      effectiveRole: 'owner',
      membershipId: { in: activeIds },
    },
  })
}
export async function create(
  p: HumanPrincipal,
  input: CreateTeamInput,
  entitlements: TeamEntitlements,
  flags: ReadonlySet<TeamFlag> = new Set()
) {
  if (
    p.memberType !== 'member' ||
    !p.activeAppAssignment ||
    !p.activeMembership ||
    !p.permissions.includes('teams.create')
  )
    return fail('projects/forbidden')
  if (
    entitlements.maxTeams !== null &&
    (!Number.isSafeInteger(entitlements.maxTeams) || entitlements.maxTeams < 0)
  )
    return fail('projects/team-entitlements-unavailable')
  assertAccessModeAvailable(input.accessMode ?? 'open', flags, entitlements)
  // Team and Project keys share one Issue identifier namespace per Tenant.
  if (
    await prisma.project.findUnique({
      where: { tenantId_key: { tenantId: p.tenantId, key: input.key } },
      select: { id: true },
    })
  )
    return fail('projects/team-key-taken')
  return prisma.$transaction(async (tx) => {
    // Count under the same lock as all creations; simultaneous requests cannot exceed the limit.
    await tx.$queryRaw`SELECT id FROM projects_tenants WHERE id = ${p.tenantId} FOR UPDATE`
    if (
      entitlements.maxTeams !== null &&
      (await tx.team.count({ where: { tenantId: p.tenantId } })) >=
        entitlements.maxTeams
    )
      return fail('projects/team-limit-reached')
    const timestamp = now()
    const team = await tx.team.create({
      data: {
        ...input,
        id: generateId('team'),
        tenantId: p.tenantId,
        createdByMembershipId: p.membershipId,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    })
    await putSource(tx, p, team.id, p.membershipId, 'owner')
    await audit(tx, p, team.id, 'team.created', {})
    return serializeTeam(team)
  })
}
export async function retrieve(p: HumanPrincipal, teamId: string) {
  const { team, resolved } = await access(prisma, p, teamId)
  if (!canDiscoverTeam(p, resolved)) return fail('projects/team-not-found')
  return serializeTeam(team)
}

/** The Teams with triage on among the first page of those this person sees. */
export async function listTriageEnabledTeams(p: HumanPrincipal) {
  const limit = 50
  const rows = await listForPrincipal(p.tenantId, p.membershipId, {
    limit,
    includeRetired: false,
    regularMember: p.memberType === 'member',
  })
  return rows
    .slice(0, limit)
    .filter((team) => team.status === 'active' && team.triageEnabled)
    .map(({ id, name, key }) => ({ id, name, key }))
}

/** Team IDs a human principal may read; callers apply this before pagination/counting. */
export async function listReadableTeamIds(
  p: HumanPrincipal,
  options: { membersOnly?: boolean } = {}
) {
  const teams = await prisma.team.findMany({
    where: { tenantId: p.tenantId, status: 'active' },
    select: { id: true },
    orderBy: { id: 'asc' },
  })
  const readable: string[] = []
  for (const team of teams) {
    const { resolved } = await access(prisma, p, team.id)
    if (canReadTeam(p, resolved) && (!options.membersOnly || resolved.role))
      readable.push(team.id)
  }
  return readable
}

/** An active Team member may use Team-owned templates, not merely see the Team. */
export async function isActiveTemplateTeamMember(
  p: HumanPrincipal,
  teamId: string
) {
  const { resolved } = await access(prisma, p, teamId)
  return (
    resolved.status === 'active' &&
    Boolean(resolved.role) &&
    canReadTeam(p, resolved)
  )
}

/** A template must not make a Project with Team-restricted readership more public. */
export async function canShareProjectSourceWithTemplateScope(
  tenantId: string,
  projectId: string,
  teamId: string | null
) {
  const linkedTeams = await prisma.projectTeam.findMany({
    where: { tenantId, projectId },
    select: { teamId: true },
  })
  return (
    linkedTeams.length === 0 ||
    (teamId !== null && linkedTeams.some((link) => link.teamId === teamId))
  )
}

export async function canReadTeamIssue(p: HumanPrincipal, teamId: string) {
  const { resolved } = await access(prisma, p, teamId)
  return canReadTeam(p, resolved)
}

export async function canEditTeamIssue(p: HumanPrincipal, teamId: string) {
  const { resolved } = await access(prisma, p, teamId)
  return canEditIssue(
    p,
    { id: '', tenantId: p.tenantId, team: resolved },
    nowUnixSeconds()
  )
}

export async function canCommentTeamIssue(p: HumanPrincipal, teamId: string) {
  const { resolved } = await access(prisma, p, teamId)
  return canCommentInTeam(p, resolved)
}

export async function canCreateIssueForTeam(p: HumanPrincipal, teamId: string) {
  const { resolved } = await access(prisma, p, teamId)
  return policyCanCreateTeamIssue(p, resolved)
}

/** Whether the principal is a member of the Team; everyone else creating Issues is a non-member (triage). */
export async function teamIssueAudience(
  p: HumanPrincipal,
  teamId: string
): Promise<'members' | 'non-members'> {
  const { resolved } = await access(prisma, p, teamId)
  return resolved.role ? 'members' : 'non-members'
}

export async function canMoveTeamIssue(
  p: HumanPrincipal,
  sourceTeamId: string,
  destinationTeamId: string
) {
  const [{ resolved: source }, { resolved: destination }] = await Promise.all([
    access(prisma, p, sourceTeamId),
    access(prisma, p, destinationTeamId),
  ])
  return policyCanMoveIssue(
    p,
    { id: '', tenantId: p.tenantId, team: source },
    destination,
    nowUnixSeconds()
  )
}

export async function update(
  p: HumanPrincipal,
  teamId: string,
  input: UpdateTeamInput,
  people: readonly CoreTeamPerson[],
  flags: ReadonlySet<TeamFlag> = new Set(),
  entitlements?: TeamEntitlements
) {
  return withLockedTeam(p.tenantId, teamId, async (tx) => {
    const { team: current } = await requireOwner(tx, p, teamId)
    if (input.triageEnabled === true) {
      // Loaded lazily: work-structure depends on Teams for access checks.
      const { ensureTeamTriageState } =
        await import('../work-structure/index.js')
      await ensureTeamTriageState(tx, p.tenantId, teamId, now())
    }
    if (
      input.accessMode !== undefined &&
      input.accessMode !== current.accessMode
    ) {
      assertAccessModeAvailable(input.accessMode, flags, entitlements)
    }
    if (input.allowGuests === false) {
      const regular = people
        .filter((m) => m.memberType === 'member')
        .map((m) => m.membershipId)
      const existing = await tx.teamMembership.count({
        where: { teamId, status: 'active', membershipId: { notIn: regular } },
      })
      if (existing) return fail('projects/team-guest-access-exists')
      // Explicit project grants are not enabled in this expansion stage.
    }
    const team = await tx.team.update({
      where: { id: teamId },
      data: { ...input, updatedAt: now() },
    })
    await audit(tx, p, teamId, 'team.updated', {})
    return serializeTeam(team)
  })
}

function assertAccessModeAvailable(
  mode: 'open' | 'closed' | 'private',
  flags: ReadonlySet<TeamFlag>,
  entitlements?: TeamEntitlements
) {
  if (mode === 'open') return
  if (
    !flags.has('projects_issue_team_required') ||
    (mode === 'closed' && !flags.has('projects_closed_teams')) ||
    (mode === 'private' && !flags.has('projects_private_teams'))
  )
    return fail('projects/not-found')
  if (mode === 'private') {
    if (!entitlements) return fail('projects/team-entitlements-unavailable')
    if (entitlements.privateTeams !== true)
      return fail('projects/team-private-not-entitled')
  }
}
function requireHierarchyPermission(p: HumanPrincipal) {
  if (
    !p.activeMembership ||
    !p.activeAppAssignment ||
    p.memberType !== 'member' ||
    !p.permissions.includes('teams.manage-hierarchy')
  )
    return fail('projects/team-hierarchy-forbidden')
}
function planHierarchy(
  teams: Map<
    string,
    {
      id: string
      tenantId: string
      parentTeamId: string | null
      status: string
      accessMode: string
      visibilityUnderPrivateParent: string | null
    }
  >,
  teamId: string,
  parentTeamId: string | null,
  maxDepth: number | null | undefined
) {
  const plan = planTeamHierarchyChange({
    teams: [...teams.values()] as TeamHierarchyNode[],
    teamId,
    parentTeamId,
    maxDepth,
  })
  if (plan.ok) return plan.change
  switch (plan.reason) {
    case 'cycle':
    case 'same-team':
      return fail('projects/team-hierarchy-cycle')
    case 'depth-exceeded':
      return fail('projects/team-hierarchy-depth-exceeded')
    case 'missing-depth-entitlement':
      return fail('projects/team-hierarchy-entitlements-unavailable')
    case 'private-parent-policy':
      return fail('projects/team-hierarchy-private-parent')
    case 'retired':
      return fail('projects/team-retired')
    default:
      return fail('projects/team-not-found')
  }
}
async function lockTenantHierarchy(tx: TeamTransaction, tenantId: string) {
  await tx.$queryRaw`WITH lock AS MATERIALIZED (SELECT pg_advisory_xact_lock(hashtext(${tenantId}), 876)) SELECT TRUE AS locked FROM lock`
}
function hierarchyAncestors(
  teams: Map<string, { parentTeamId: string | null }>,
  teamId: string,
  parentOverride?: { teamId: string; parentTeamId: string | null }
) {
  const ids: string[] = []
  const seen = new Set([teamId])
  let parentId =
    parentOverride?.teamId === teamId
      ? parentOverride.parentTeamId
      : (teams.get(teamId)?.parentTeamId ?? null)
  while (parentId) {
    if (seen.has(parentId)) return fail('projects/team-hierarchy-cycle')
    seen.add(parentId)
    ids.push(parentId)
    parentId =
      parentOverride?.teamId === parentId
        ? parentOverride.parentTeamId
        : (teams.get(parentId)?.parentTeamId ?? null)
  }
  return ids
}
async function previewParentChangeInTransaction(
  tx: TeamTransaction,
  p: HumanPrincipal,
  teamId: string,
  parentTeamId: string | null,
  entitlements: TeamEntitlements,
  people: readonly CoreTeamPerson[]
) {
  const teams = await teamHierarchyMap(tx, p.tenantId)
  const change = planHierarchy(
    teams,
    teamId,
    parentTeamId,
    entitlements.maxHierarchyDepth
  )
  const root = teams.get(teamId)!
  const childMemberships = await tx.teamMembership.findMany({
    where: {
      tenantId: p.tenantId,
      teamId: { in: change.affectedTeamIds },
      status: 'active',
    },
    select: { teamId: true, membershipId: true },
  })
  const regularMembershipIds = new Set(
    people
      .filter(
        (person) =>
          person.memberType === 'member' &&
          person.status === 'active' &&
          person.projectsAccess
      )
      .map((person) => person.membershipId)
  )
  const eligible = childMemberships.filter((member) =>
    regularMembershipIds.has(member.membershipId)
  )
  const guestIds = new Set(
    people
      .filter(
        (person) =>
          person.memberType === 'guest' &&
          person.status === 'active' &&
          person.projectsAccess
      )
      .map((person) => person.membershipId)
  )
  const guests = childMemberships.filter((member) =>
    guestIds.has(member.membershipId)
  )
  const unresolved = childMemberships.filter(
    (member) =>
      people.find((person) => person.membershipId === member.membershipId)
        ?.memberType === 'unknown'
  )
  if (unresolved.length > 0)
    return fail('projects/team-membership-type-unavailable')
  let parentSourcesAdded = 0
  let parentSourcesRemoved = 0
  for (const member of eligible) {
    const oldAncestors = hierarchyAncestors(teams, member.teamId)
    const newAncestors = hierarchyAncestors(teams, member.teamId, {
      teamId,
      parentTeamId,
    })
    parentSourcesAdded += newAncestors.filter(
      (id) => !oldAncestors.includes(id)
    ).length
    parentSourcesRemoved += oldAncestors.filter(
      (id) => !newAncestors.includes(id)
    ).length
  }
  return {
    change,
    teamUpdatedAt: Number(root.updatedAt),
    membershipEffects: {
      eligibleDescendantMemberships: eligible.length,
      guestMembershipsExempt: guests.length,
      ineligibleMemberships:
        childMemberships.length - eligible.length - guests.length,
      parentMembershipSourcesAdded: parentSourcesAdded,
      parentMembershipSourcesRemoved: parentSourcesRemoved,
    },
    inheritedConfigurations: { workflowConflicts: [], cycleConflicts: [] },
  }
}
export async function previewParentChange(
  p: HumanPrincipal,
  teamId: string,
  parentTeamId: string | null,
  entitlements: TeamEntitlements,
  people: readonly CoreTeamPerson[]
) {
  requireHierarchyPermission(p)
  return prisma.$transaction(async (tx) => {
    await lockTenantHierarchy(tx, p.tenantId)
    return previewParentChangeInTransaction(
      tx,
      p,
      teamId,
      parentTeamId,
      entitlements,
      people
    )
  })
}
export async function changeParent(
  p: HumanPrincipal,
  teamId: string,
  parentTeamId: string | null,
  expectedUpdatedAt: number,
  entitlements: TeamEntitlements,
  people: readonly CoreTeamPerson[]
) {
  requireHierarchyPermission(p)
  return prisma.$transaction(async (tx) => {
    await lockTenantHierarchy(tx, p.tenantId)
    const preview = await previewParentChangeInTransaction(
      tx,
      p,
      teamId,
      parentTeamId,
      entitlements,
      people
    )
    if (preview.teamUpdatedAt !== expectedUpdatedAt)
      return fail('projects/team-hierarchy-preview-stale')
    if (preview.change.fromParentTeamId === preview.change.toParentTeamId)
      return fail('projects/team-hierarchy-preview-stale')
    const updated = await tx.team.update({
      where: { id: teamId },
      data: { parentTeamId, updatedAt: now() },
    })
    for (const descendantId of preview.change.affectedTeamIds) {
      const memberships = await tx.teamMembership.findMany({
        where: { tenantId: p.tenantId, teamId: descendantId, status: 'active' },
        select: { membershipId: true },
      })
      for (const member of memberships)
        await syncHierarchyRequirements(
          tx,
          p.tenantId,
          descendantId,
          member.membershipId,
          people
        )
    }
    await audit(tx, p, teamId, 'team.parent_changed', {
      fromParentTeamId: preview.change.fromParentTeamId,
      toParentTeamId: parentTeamId,
      affectedTeamCount: preview.change.affectedTeamIds.length,
      parentMembershipSourcesAdded:
        preview.membershipEffects.parentMembershipSourcesAdded,
      parentMembershipSourcesRemoved:
        preview.membershipEffects.parentMembershipSourcesRemoved,
    })
    return serializeTeam(updated)
  })
}
export async function setRetired(
  p: HumanPrincipal,
  teamId: string,
  retired: boolean,
  people: readonly CoreTeamPerson[]
) {
  return withLockedTeam(p.tenantId, teamId, async (tx) => {
    await requireOwner(tx, p, teamId)
    if (!retired && !(await activeOwners(tx, teamId, people)))
      return fail('projects/team-final-owner')
    const team = await tx.team.update({
      where: { id: teamId },
      data: {
        status: retired ? 'retired' : 'active',
        retiredAt: retired ? now() : null,
        updatedAt: now(),
      },
    })
    await audit(tx, p, teamId, retired ? 'team.retired' : 'team.restored', {})
    return serializeTeam(team)
  })
}
export async function listMembers(p: HumanPrincipal, teamId: string) {
  const { resolved } = await access(prisma, p, teamId)
  if (!canReadTeam(p, resolved)) return fail('projects/team-not-found')
  const members = await prisma.teamMembership.findMany({
    where: { tenantId: p.tenantId, teamId, status: 'active' },
    include: { sources: true },
    orderBy: { id: 'asc' },
  })
  return members.map((m) => ({
    ...m,
    createdAt: Number(m.createdAt),
    updatedAt: Number(m.updatedAt),
    sources: m.sources.map((s) => ({ ...s, createdAt: Number(s.createdAt) })),
  }))
}
export async function addMember(
  p: HumanPrincipal,
  teamId: string,
  membershipId: string,
  role: TeamRole,
  people: readonly CoreTeamPerson[],
  selfJoin = false
) {
  return withLockedTeam(p.tenantId, teamId, async (tx) => {
    const { team, resolved } = await access(tx, p, teamId)
    if (!canDiscoverTeam(p, resolved)) return fail('projects/team-not-found')
    if (team.status !== 'active') return fail('projects/team-retired')
    if (selfJoin) {
      if (
        membershipId !== p.membershipId ||
        role !== 'member' ||
        !canJoinTeam(p, resolved)
      )
        return fail('projects/forbidden')
    } else if (!canManageTeam(p, resolved))
      return fail('projects/team-not-found')
    validPerson(
      people.find((m) => m.membershipId === membershipId),
      team.allowGuests,
      role
    )
    const existing = await tx.teamMembership.findUnique({
      where: { teamId_membershipId: { teamId, membershipId } },
      include: { sources: true },
    })
    const future = [
      ...withoutSource(
        (existing?.sources ?? []) as MembershipSource[],
        'direct'
      ),
      { sourceType: 'direct' as const, sourceId: '', grantedRole: role },
    ]
    if (
      existing?.effectiveRole === 'owner' &&
      effectiveRole(future) !== 'owner' &&
      !(await activeOwners(tx, teamId, people, membershipId))
    )
      return fail('projects/team-final-owner')
    await putSource(tx, p, teamId, membershipId, role)
    await syncHierarchyRequirements(
      tx,
      p.tenantId,
      teamId,
      membershipId,
      people
    )
    await audit(
      tx,
      p,
      teamId,
      existing ? 'team.member_role_changed' : 'team.member_added',
      {
        membershipId,
        role: effectiveRole(future),
        requestedRole: role,
        previousRole: existing?.effectiveRole ?? null,
      }
    )
    return { membershipId, role: effectiveRole(future) }
  })
}
export async function removeDirectMember(
  p: HumanPrincipal,
  teamId: string,
  membershipId: string,
  people: readonly CoreTeamPerson[],
  selfLeave = false
) {
  return withLockedTeam(p.tenantId, teamId, async (tx) => {
    const { team, resolved } = await access(tx, p, teamId)
    if (
      !canManageTeam(p, resolved) &&
      !(
        selfLeave &&
        p.membershipId === membershipId &&
        canReadTeam(p, resolved)
      )
    )
      return fail('projects/team-not-found')
    const member = await tx.teamMembership.findUnique({
      where: { teamId_membershipId: { teamId, membershipId } },
      include: { sources: true },
    })
    if (!member) return fail('projects/team-member-not-found')
    const remaining = withoutSource(
      member.sources as MembershipSource[],
      'direct'
    )
    if (remaining.some((s) => s.sourceType === 'child_team_requirement'))
      return fail('projects/team-parent-membership-required')
    const role = effectiveRole(remaining)
    if (
      team.status === 'active' &&
      member.effectiveRole === 'owner' &&
      role !== 'owner' &&
      !(await activeOwners(tx, teamId, people, membershipId))
    )
      return fail('projects/team-final-owner')
    await tx.teamMembershipSource.deleteMany({
      where: {
        teamMembershipId: member.id,
        sourceType: 'direct',
        sourceId: '',
      },
    })
    if (role)
      await tx.teamMembership.update({
        where: { id: member.id },
        data: { effectiveRole: role, updatedAt: now() },
      })
    else {
      await tx.teamMembership.delete({ where: { id: member.id } })
      await removeHierarchyRequirements(tx, p.tenantId, teamId, membershipId)
    }
    await audit(tx, p, teamId, 'team.member_removed', {
      membershipId,
      sourceType: 'direct',
      membershipRetained: Boolean(role),
    })
    return { membershipId, membershipRetained: Boolean(role) }
  })
}
export async function claimOwnership(
  p: HumanPrincipal,
  teamId: string,
  people: readonly CoreTeamPerson[]
) {
  return withLockedTeam(p.tenantId, teamId, async (tx) => {
    const { team, resolved } = await access(tx, p, teamId)
    const ownerless = !(await activeOwners(tx, teamId, people))
    if (!canDiscoverOwnerlessTeam(p, resolved, ownerless))
      return fail('projects/team-not-found')
    await putSource(tx, p, teamId, p.membershipId, 'owner')
    // A durable event enables notification after delivery-time authorization.
    await audit(tx, p, teamId, 'team.owner_claimed', { explicitClaim: true })
    return serializeTeam(team)
  })
}
export async function ownerlessMetadata(
  p: HumanPrincipal,
  people: readonly CoreTeamPerson[]
) {
  if (
    !p.permissions.includes('teams.claim-ownership') ||
    p.memberType !== 'member' ||
    !p.activeMembership ||
    !p.activeAppAssignment
  )
    return fail('projects/forbidden')
  const activeIds = people
    .filter(
      (m) =>
        m.projectsAccess && m.status === 'active' && m.memberType !== 'guest'
    )
    .map((m) => m.membershipId)
  return prisma.team.findMany({
    where: {
      tenantId: p.tenantId,
      memberships: {
        none: {
          status: 'active',
          effectiveRole: 'owner',
          membershipId: { in: activeIds },
        },
      },
    },
    select: { id: true, name: true, status: true, accessMode: true },
  })
}

function serializeProjectTeam(association: {
  id: string
  tenantId: string
  projectId: string
  teamId: string
  role: string
  createdAt: bigint
  team: import('../../db/generated/prisma/client.js').Team
}) {
  return {
    object: 'projects.project_team' as const,
    id: association.id,
    tenantId: association.tenantId,
    projectId: association.projectId,
    teamId: association.teamId,
    role: association.role as 'lead' | 'contributor',
    createdAt: Number(association.createdAt),
    team: serializeTeam(association.team),
  }
}

export async function listProjectTeams(p: HumanPrincipal, projectId: string) {
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId: p.tenantId },
    select: { id: true },
  })
  if (!project) return fail('projects/project-not-found')
  const associations = await prisma.projectTeam.findMany({
    where: { tenantId: p.tenantId, projectId },
    include: {
      team: {
        include: {
          memberships: {
            where: { membershipId: p.membershipId, status: 'active' },
            include: { sources: true },
          },
        },
      },
    },
    orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
  })
  const readable = []
  for (const association of associations) {
    // Resolve the same parent/privacy semantics used by Team endpoints before
    // exposing an association through a Project the caller can otherwise see.
    const { resolved } = await access(prisma, p, association.teamId)
    if (canDiscoverTeam(p, resolved)) readable.push(association)
  }
  return readable.map(serializeProjectTeam)
}

export async function attachProjectTeam(
  p: HumanPrincipal,
  projectId: string,
  teamId: string,
  role: 'lead' | 'contributor'
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM projects_projects WHERE tenant_id = ${p.tenantId} AND id = ${projectId} FOR UPDATE`
    const project = await tx.project.findFirst({
      where: { id: projectId, tenantId: p.tenantId },
      select: { id: true },
    })
    if (!project) return fail('projects/project-not-found')
    await tx.$queryRaw`SELECT id FROM projects_teams WHERE tenant_id = ${p.tenantId} AND id = ${teamId} FOR UPDATE`
    const { team, resolved } = await access(tx, p, teamId)
    if (!canManageTeam(p, resolved)) return fail('projects/team-not-found')
    if (
      team.status !== 'active' ||
      team.accessMode !== 'open' ||
      team.parentTeamId
    )
      return fail('projects/invalid-request')

    const currentAssociation = await tx.projectTeam.findUnique({
      where: { projectId_teamId: { projectId, teamId } },
    })
    const currentLead = await tx.projectTeam.findFirst({
      where: { tenantId: p.tenantId, projectId, role: 'lead' },
    })
    if (
      role === 'contributor' &&
      (!currentLead ||
        currentLead.teamId === teamId ||
        currentAssociation?.role === 'lead')
    )
      return fail('projects/project-lead-team-required')

    if (role === 'lead') {
      const previous = currentLead
      if (previous && previous.teamId !== teamId) {
        await tx.$queryRaw`SELECT id FROM projects_teams WHERE tenant_id = ${p.tenantId} AND id = ${previous.teamId} FOR UPDATE`
        const { resolved: previousTeam } = await access(tx, p, previous.teamId)
        if (!canManageTeam(p, previousTeam))
          return fail('projects/team-not-found')
      }
      await tx.projectTeam.updateMany({
        where: { tenantId: p.tenantId, projectId, role: 'lead' },
        data: { role: 'contributor' },
      })
      if (previous && previous.teamId !== teamId)
        await audit(tx, p, previous.teamId, 'project.lead_team_changed', {
          projectId,
          fromTeamId: previous.teamId,
          toTeamId: teamId,
        })
    }
    const timestamp = now()
    const association = await tx.projectTeam.upsert({
      where: { projectId_teamId: { projectId, teamId } },
      create: {
        id: generateId('projectTeam'),
        tenantId: p.tenantId,
        projectId,
        teamId,
        role,
        createdAt: timestamp,
      },
      update: { role },
      include: { team: true },
    })
    await audit(
      tx,
      p,
      teamId,
      role === 'lead' ? 'project.lead_team_changed' : 'project.team_added',
      { projectId, role }
    )
    if (!currentAssociation)
      await recordProjectEvents(tx, {
        tenantId: p.tenantId,
        projectId,
        actor: { type: 'user', id: p.membershipId },
        createdAt: timestamp,
        events: [
          {
            type: 'team_added',
            to: teamId,
            metadata: { role, actorIdKind: 'membership' },
          },
        ],
      })
    return serializeProjectTeam(association)
  })
}

/**
 * Non-terminal Issues a Team still owns in a Project. Terminal means the
 * workflow state category is completed or canceled; deleted and archived
 * Issues are out of play.
 */
async function openIssueCounts(
  tx: TeamTransaction,
  tenantId: string,
  projectId: string,
  teamId: string
) {
  const rows = await tx.issue.groupBy({
    by: ['workflowStateId'],
    where: {
      tenantId,
      projectId,
      teamId,
      deletedAt: null,
      archivedAt: null,
      workflowState: { is: { category: { notIn: ['completed', 'canceled'] } } },
    },
    _count: { _all: true },
  })
  if (rows.length === 0) return { total: 0, byCategory: {} }
  const states = await tx.workflowState.findMany({
    where: { tenantId, id: { in: rows.map((row) => row.workflowStateId) } },
    select: { id: true, category: true },
  })
  const category = new Map(states.map((state) => [state.id, state.category]))
  const byCategory: Record<string, number> = {}
  let total = 0
  for (const row of rows) {
    const key = category.get(row.workflowStateId) ?? 'unknown'
    byCategory[key] = (byCategory[key] ?? 0) + row._count._all
    total += row._count._all
  }
  return { total, byCategory }
}

export async function removeProjectTeam(
  p: HumanPrincipal,
  projectId: string,
  teamId: string
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM projects_projects WHERE tenant_id = ${p.tenantId} AND id = ${projectId} FOR UPDATE`
    const project = await tx.project.findFirst({
      where: { id: projectId, tenantId: p.tenantId },
      select: { id: true },
    })
    if (!project) return fail('projects/project-not-found')
    await tx.$queryRaw`SELECT id FROM projects_teams WHERE tenant_id = ${p.tenantId} AND id = ${teamId} FOR UPDATE`
    const { resolved } = await access(tx, p, teamId)
    if (!canManageTeam(p, resolved)) return fail('projects/team-not-found')
    const association = await tx.projectTeam.findUnique({
      where: { projectId_teamId: { projectId, teamId } },
    })
    if (!association) return fail('projects/team-not-found')
    if (association.role === 'lead') return fail('projects/invalid-request')
    const open = await openIssueCounts(tx, p.tenantId, projectId, teamId)
    if (open.total > 0)
      return fail('projects/project-team-has-open-issues', {
        projectId,
        teamId,
        openIssueCount: open.total,
        byCategory: open.byCategory,
      })
    await tx.projectTeam.delete({ where: { id: association.id } })
    await audit(tx, p, teamId, 'project.team_removed', { projectId })
    await recordProjectEvents(tx, {
      tenantId: p.tenantId,
      projectId,
      actor: { type: 'user', id: p.membershipId },
      createdAt: now(),
      events: [
        {
          type: 'team_removed',
          from: teamId,
          metadata: { actorIdKind: 'membership' },
        },
      ],
    })
    return { id: association.id, projectId, teamId, removed: true }
  })
}

function serializeGroupBinding(row: {
  id: string
  tenantId: string
  teamId: string
  orgGroupId: string
  syncMode: string
  onUnbind: string
  status: string
  lastSyncedAt: bigint | null
  lastSyncStatus: string | null
  lastSyncError: string | null
  createdByMembershipId: string
  createdAt: bigint
  updatedAt: bigint
}) {
  return {
    object: 'projects.team_group_binding' as const,
    id: row.id,
    tenantId: row.tenantId,
    teamId: row.teamId,
    orgGroupId: row.orgGroupId,
    syncMode: row.syncMode as 'additive',
    onUnbind: row.onUnbind as 'remove_group_sourced' | 'convert_to_direct',
    status: row.status as 'active' | 'paused',
    lastSyncedAt: row.lastSyncedAt == null ? null : Number(row.lastSyncedAt),
    lastSyncStatus: row.lastSyncStatus as 'success' | 'failed' | null,
    lastSyncError: row.lastSyncError,
    createdByMembershipId: row.createdByMembershipId,
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  }
}

type GroupSnapshot = { membershipIds: readonly string[] }

export async function assertTeamOwner(p: HumanPrincipal, teamId: string) {
  const { resolved } = await access(prisma, p, teamId)
  if (!canManageTeam(p, resolved)) return fail('projects/team-not-found')
  return true
}

export async function retrieveGroupBinding(
  p: HumanPrincipal,
  teamId: string,
  bindingId: string
) {
  const { resolved } = await access(prisma, p, teamId)
  if (!canManageTeam(p, resolved)) return fail('projects/team-not-found')
  const binding = await prisma.teamGroupBinding.findFirst({
    where: { id: bindingId, tenantId: p.tenantId, teamId },
  })
  if (!binding) return fail('projects/team-group-binding-not-found')
  return serializeGroupBinding(binding)
}

async function applyGroupSnapshot(
  tx: TeamTransaction,
  p: HumanPrincipal,
  teamId: string,
  bindingId: string,
  groupId: string,
  snapshot: GroupSnapshot,
  people: readonly CoreTeamPerson[]
) {
  const peopleByMembershipId = new Map(
    people.map((person) => [person.membershipId, person])
  )
  if (
    snapshot.membershipIds.some(
      (membershipId) =>
        peopleByMembershipId.get(membershipId)?.projectsAccess &&
        peopleByMembershipId.get(membershipId)?.memberType === 'unknown'
    )
  )
    return fail('projects/team-membership-type-unavailable')
  const eligible = new Set(
    people
      .filter(
        (person) =>
          person.status === 'active' &&
          person.projectsAccess &&
          person.memberType === 'member'
      )
      .map((person) => person.membershipId)
  )
  const desired = new Set(
    snapshot.membershipIds.filter((id) => eligible.has(id))
  )
  const existingSources = await tx.teamMembershipSource.findMany({
    where: {
      sourceType: 'org_group',
      sourceId: groupId,
      teamMembership: { tenantId: p.tenantId, teamId },
    },
    include: { teamMembership: true },
  })
  const existingIds = new Set(
    existingSources.map((source) => source.teamMembership.membershipId)
  )
  let added = 0
  let removed = 0
  let retained = 0

  for (const membershipId of desired) {
    const timestamp = now()
    const teamMembership = await tx.teamMembership.upsert({
      where: { teamId_membershipId: { teamId, membershipId } },
      create: {
        id: generateId('teamMembership'),
        tenantId: p.tenantId,
        teamId,
        membershipId,
        effectiveRole: 'member',
        status: 'active',
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      update: { status: 'active', updatedAt: timestamp },
    })
    await tx.teamMembershipSource.upsert({
      where: {
        teamMembershipId_sourceType_sourceId: {
          teamMembershipId: teamMembership.id,
          sourceType: 'org_group',
          sourceId: groupId,
        },
      },
      create: {
        id: generateId('teamMembershipSource'),
        tenantId: teamMembership.tenantId,
        teamMembershipId: teamMembership.id,
        sourceType: 'org_group',
        sourceId: groupId,
        grantedRole: 'member',
        createdAt: timestamp,
      },
      update: { grantedRole: 'member' },
    })
    const sources = await tx.teamMembershipSource.findMany({
      where: { teamMembershipId: teamMembership.id },
    })
    const role = effectiveRole(sources as MembershipSource[]) ?? 'member'
    await tx.teamMembership.update({
      where: { id: teamMembership.id },
      data: { effectiveRole: role, updatedAt: timestamp },
    })
    await syncHierarchyRequirements(
      tx,
      p.tenantId,
      teamId,
      membershipId,
      people
    )
    if (existingIds.has(membershipId)) retained += 1
    else added += 1
  }

  for (const source of existingSources) {
    const membershipId = source.teamMembership.membershipId
    if (desired.has(membershipId)) continue
    await tx.teamMembershipSource.delete({ where: { id: source.id } })
    const remaining = await tx.teamMembershipSource.findMany({
      where: { teamMembershipId: source.teamMembershipId },
    })
    const role = effectiveRole(remaining as MembershipSource[])
    if (role) {
      await tx.teamMembership.update({
        where: { id: source.teamMembershipId },
        data: { effectiveRole: role, updatedAt: now() },
      })
      retained += 1
    } else {
      await tx.teamMembership.delete({
        where: { id: source.teamMembershipId },
      })
      await removeHierarchyRequirements(
        tx,
        p.tenantId,
        teamId,
        source.teamMembership.membershipId
      )
    }
    removed += 1
  }

  const timestamp = now()
  await tx.teamGroupBinding.update({
    where: { id: bindingId },
    data: {
      lastSyncedAt: timestamp,
      lastSyncStatus: 'success',
      lastSyncError: null,
      updatedAt: timestamp,
    },
  })
  await audit(tx, p, teamId, 'team.group_sync_completed', {
    groupId,
    added,
    removed,
    retained,
  })
  return {
    groupId,
    addedMembershipCount: added,
    removedGroupSourceCount: removed,
    retainedMembershipCount: retained,
    skippedIneligibleCount: snapshot.membershipIds.length - desired.size,
    lastSyncedAt: Number(timestamp),
  }
}

export async function listGroupBindings(p: HumanPrincipal, teamId: string) {
  return withLockedTeam(p.tenantId, teamId, async (tx) => {
    await requireOwner(tx, p, teamId)
    const rows = await tx.teamGroupBinding.findMany({
      where: { tenantId: p.tenantId, teamId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    })
    return rows.map(serializeGroupBinding)
  })
}

export async function createGroupBinding(
  p: HumanPrincipal,
  teamId: string,
  groupId: string,
  onUnbind: 'remove_group_sourced' | 'convert_to_direct',
  snapshot: GroupSnapshot,
  people: readonly CoreTeamPerson[]
) {
  return withLockedTeam(p.tenantId, teamId, async (tx) => {
    const { team } = await requireOwner(tx, p, teamId)
    if (team.status !== 'active') return fail('projects/team-retired')
    const existing = await tx.teamGroupBinding.findUnique({
      where: {
        tenantId_teamId_orgGroupId: {
          tenantId: p.tenantId,
          teamId,
          orgGroupId: groupId,
        },
      },
    })
    if (existing) return fail('projects/team-group-binding-exists')
    const timestamp = now()
    const binding = await tx.teamGroupBinding.create({
      data: {
        id: generateId('teamGroupBinding'),
        tenantId: p.tenantId,
        teamId,
        orgGroupId: groupId,
        syncMode: 'additive',
        onUnbind,
        status: 'active',
        createdByMembershipId: p.membershipId,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    })
    const sync = await applyGroupSnapshot(
      tx,
      p,
      teamId,
      binding.id,
      groupId,
      snapshot,
      people
    )
    await audit(tx, p, teamId, 'team.group_binding_created', {
      groupId,
      syncMode: 'additive',
      onUnbind,
    })
    return {
      binding: serializeGroupBinding({
        ...binding,
        ...{
          lastSyncedAt: timestamp,
          lastSyncStatus: 'success',
          lastSyncError: null,
        },
      }),
      sync,
    }
  })
}

export async function syncGroupBinding(
  p: HumanPrincipal,
  teamId: string,
  bindingId: string,
  snapshot: GroupSnapshot,
  people: readonly CoreTeamPerson[]
) {
  return withLockedTeam(p.tenantId, teamId, async (tx) => {
    const { team } = await requireOwner(tx, p, teamId)
    const binding = await tx.teamGroupBinding.findFirst({
      where: { id: bindingId, tenantId: p.tenantId, teamId, status: 'active' },
    })
    if (!binding) return fail('projects/team-group-binding-not-found')
    if (team.status !== 'active') return fail('projects/team-retired')
    const sync = await applyGroupSnapshot(
      tx,
      p,
      teamId,
      binding.id,
      binding.orgGroupId,
      snapshot,
      people
    )
    return {
      binding: serializeGroupBinding({
        ...binding,
        lastSyncedAt: now(),
        lastSyncStatus: 'success',
        lastSyncError: null,
      }),
      sync,
    }
  })
}

/** System reconciliation uses a distinct audit principal and the same locked,
 * provenance-aware planner as owner-triggered synchronization. */
export async function syncGroupBindingFromSystem(
  tenantId: string,
  teamId: string,
  bindingId: string,
  snapshot: GroupSnapshot,
  people: readonly CoreTeamPerson[]
) {
  const system: HumanPrincipal = {
    kind: 'human',
    tenantId,
    membershipId: 'system:core-group-reconciliation',
    activeMembership: true,
    activeAppAssignment: true,
    memberType: 'member',
    permissions: [],
  }
  return withLockedTeam(tenantId, teamId, async (tx) => {
    const team = await tx.team.findFirst({ where: { id: teamId, tenantId } })
    const binding = await tx.teamGroupBinding.findFirst({
      where: { id: bindingId, tenantId, teamId, status: 'active' },
    })
    if (!team || !binding) return fail('projects/team-group-binding-not-found')
    if (team.status !== 'active') return { skipped: true as const }
    const sync = await applyGroupSnapshot(
      tx,
      system,
      teamId,
      binding.id,
      binding.orgGroupId,
      snapshot,
      people
    )
    return { skipped: false as const, sync }
  })
}

export async function markGroupBindingSyncFailedFromSystem(
  tenantId: string,
  teamId: string,
  bindingId: string,
  message: string
) {
  const system: HumanPrincipal = {
    kind: 'human',
    tenantId,
    membershipId: 'system:core-group-reconciliation',
    activeMembership: true,
    activeAppAssignment: true,
    memberType: 'member',
    permissions: [],
  }
  return withLockedTeam(tenantId, teamId, async (tx) => {
    const binding = await tx.teamGroupBinding.findFirst({
      where: { id: bindingId, tenantId, teamId, status: 'active' },
    })
    if (!binding) return false
    await tx.teamGroupBinding.update({
      where: { id: binding.id },
      data: {
        lastSyncStatus: 'failed',
        lastSyncError: message.slice(0, 1000),
        updatedAt: now(),
      },
    })
    await audit(tx, system, teamId, 'team.group_sync_failed', {
      groupId: binding.orgGroupId,
    })
    return true
  })
}

export async function markGroupBindingSyncFailed(
  p: HumanPrincipal,
  teamId: string,
  bindingId: string,
  message: string
) {
  return withLockedTeam(p.tenantId, teamId, async (tx) => {
    await requireOwner(tx, p, teamId)
    const binding = await tx.teamGroupBinding.findFirst({
      where: { id: bindingId, tenantId: p.tenantId, teamId },
    })
    if (!binding) return fail('projects/team-group-binding-not-found')
    const updated = await tx.teamGroupBinding.update({
      where: { id: binding.id },
      data: {
        lastSyncStatus: 'failed',
        lastSyncError: message.slice(0, 1000),
        updatedAt: now(),
      },
    })
    await audit(tx, p, teamId, 'team.group_sync_failed', {
      groupId: binding.orgGroupId,
    })
    return serializeGroupBinding(updated)
  })
}

export async function previewGroupUnbind(
  p: HumanPrincipal,
  teamId: string,
  bindingId: string
) {
  return withLockedTeam(p.tenantId, teamId, async (tx) => {
    await requireOwner(tx, p, teamId)
    const binding = await tx.teamGroupBinding.findFirst({
      where: { id: bindingId, tenantId: p.tenantId, teamId },
    })
    if (!binding) return fail('projects/team-group-binding-not-found')
    const memberships = await tx.teamMembership.findMany({
      where: {
        tenantId: p.tenantId,
        teamId,
        sources: {
          some: { sourceType: 'org_group', sourceId: binding.orgGroupId },
        },
      },
      include: { sources: true },
      orderBy: { membershipId: 'asc' },
    })
    const rows = memberships.map((membership) => {
      const retainedSources = withoutSource(
        membership.sources as MembershipSource[],
        'org_group',
        binding.orgGroupId
      )
      const nextRole = effectiveRole(retainedSources)
      return {
        membershipId: membership.membershipId,
        roleBefore: membership.effectiveRole,
        retainedByOtherSource: Boolean(nextRole),
        roleAfterRemoval: nextRole,
        wouldConvertToDirect: !retainedSources.some(
          (source) => source.sourceType === 'direct'
        ),
      }
    })
    return {
      bindingId,
      groupId: binding.orgGroupId,
      affectedMemberships: rows.length,
      retainedMemberships: rows.filter((row) => row.retainedByOtherSource)
        .length,
      membershipLosses: rows.filter((row) => !row.retainedByOtherSource).length,
      convertibleMemberships: rows.filter((row) => row.wouldConvertToDirect)
        .length,
      members: rows,
    }
  })
}

export async function unbindGroup(
  p: HumanPrincipal,
  teamId: string,
  bindingId: string,
  choice: 'remove_group_sourced' | 'convert_to_direct'
) {
  return withLockedTeam(p.tenantId, teamId, async (tx) => {
    await requireOwner(tx, p, teamId)
    const binding = await tx.teamGroupBinding.findFirst({
      where: { id: bindingId, tenantId: p.tenantId, teamId },
    })
    if (!binding) return fail('projects/team-group-binding-not-found')
    const memberships = await tx.teamMembership.findMany({
      where: {
        tenantId: p.tenantId,
        teamId,
        sources: {
          some: { sourceType: 'org_group', sourceId: binding.orgGroupId },
        },
      },
      include: { sources: true },
    })
    let converted = 0
    let retained = 0
    let removed = 0
    for (const membership of memberships) {
      const timestamp = now()
      if (choice === 'convert_to_direct') {
        const direct = await tx.teamMembershipSource.findUnique({
          where: {
            teamMembershipId_sourceType_sourceId: {
              teamMembershipId: membership.id,
              sourceType: 'direct',
              sourceId: '',
            },
          },
        })
        if (!direct) {
          await tx.teamMembershipSource.create({
            data: {
              id: generateId('teamMembershipSource'),
              tenantId: membership.tenantId,
              teamMembershipId: membership.id,
              sourceType: 'direct',
              sourceId: '',
              grantedRole: 'member',
              createdAt: timestamp,
            },
          })
          converted += 1
        }
      }
      await tx.teamMembershipSource.deleteMany({
        where: {
          teamMembershipId: membership.id,
          sourceType: 'org_group',
          sourceId: binding.orgGroupId,
        },
      })
      const remaining = await tx.teamMembershipSource.findMany({
        where: { teamMembershipId: membership.id },
      })
      const role = effectiveRole(remaining as MembershipSource[])
      if (role) {
        await tx.teamMembership.update({
          where: { id: membership.id },
          data: { effectiveRole: role, updatedAt: timestamp },
        })
        retained += 1
      } else {
        await tx.teamMembership.delete({ where: { id: membership.id } })
        removed += 1
      }
    }
    await tx.teamGroupBinding.delete({ where: { id: binding.id } })
    await audit(tx, p, teamId, 'team.group_binding_removed', {
      groupId: binding.orgGroupId,
      choice,
      converted,
      retained,
      removed,
    })
    return {
      bindingId,
      groupId: binding.orgGroupId,
      choice,
      convertedMembershipCount: converted,
      retainedMembershipCount: retained,
      removedMembershipCount: removed,
    }
  })
}
