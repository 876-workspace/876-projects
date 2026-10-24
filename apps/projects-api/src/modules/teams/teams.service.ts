import {
  canDiscoverTeam,
  canJoinTeam,
  canManageTeam,
  canReadTeam,
  canDiscoverOwnerlessTeam,
  effectiveRole,
  withoutSource,
  type AccessTeam,
  type HumanPrincipal,
  type CreateTeamInput,
  type UpdateTeamInput,
  type MembershipSource,
  type TeamRole,
} from '@876/projects/teams'
import { getError, type ProjectsErrorCode } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import type { CoreTeamPerson } from '../../platform/team-identity.js'
import {
  prisma,
  withLockedTeam,
  type TeamTransaction,
} from './teams.repository.js'
import { serializeTeam } from './teams.serializers.js'
import type { TeamEntitlements } from './team-entitlements.js'

export class TeamOperationError extends Error {
  constructor(public code: ProjectsErrorCode) {
    super(getError(code).message)
  }
}
function fail(code: ProjectsErrorCode): never {
  throw new TeamOperationError(code)
}
const now = () => toDbUnixSeconds(nowUnixSeconds())
async function audit(
  tx: TeamTransaction,
  p: HumanPrincipal,
  teamId: string,
  type: string,
  payload: Record<string, string | boolean | null>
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
  const resolved: AccessTeam = {
    ...team,
    accessMode: team.accessMode as AccessTeam['accessMode'],
    nonMemberAccess: team.nonMemberAccess as AccessTeam['nonMemberAccess'],
    status: team.status as AccessTeam['status'],
    role: effectiveRole(
      (team.memberships[0]?.sources ?? []) as MembershipSource[]
    ),
  }
  return { team, resolved }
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
async function activeOwners(
  tx: TeamTransaction,
  teamId: string,
  people: readonly CoreTeamPerson[],
  exclude?: string
) {
  const activeIds = people
    .filter(
      (m) =>
        m.memberType !== 'guest' &&
        m.status === 'active' &&
        m.projectsAccess &&
        m.membershipId !== exclude
    )
    .map((m) => m.membershipId)
  return tx.teamMembership.count({
    where: {
      teamId,
      status: 'active',
      effectiveRole: 'owner',
      membershipId: { in: activeIds },
    },
  })
}
export async function create(
  p: HumanPrincipal,
  input: CreateTeamInput,
  entitlements: TeamEntitlements
) {
  if (
    p.memberType !== 'member' ||
    !p.activeAppAssignment ||
    !p.activeMembership ||
    !p.permissions.includes('projects.team.create')
  )
    return fail('projects/forbidden')
  if (
    entitlements.maxTeams !== null &&
    (!Number.isSafeInteger(entitlements.maxTeams) || entitlements.maxTeams < 0)
  )
    return fail('projects/team-entitlements-unavailable')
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
export async function update(
  p: HumanPrincipal,
  teamId: string,
  input: UpdateTeamInput,
  people: readonly CoreTeamPerson[]
) {
  return withLockedTeam(p.tenantId, teamId, async (tx) => {
    await requireOwner(tx, p, teamId)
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
    else await tx.teamMembership.delete({ where: { id: member.id } })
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
    !p.permissions.includes('projects.team.claim_ownership') ||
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
