import { prisma } from '../../db/index.js'
import { readCoreGroupSnapshot } from '../../platform/core-groups.js'
import {
  loadCoreTeamPeople,
  resolveTeamFlags,
  type CoreTeamPerson,
} from '../../platform/team-identity.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { applyDocsTeamspaceMembershipSnapshot } from './docs.teamspace-membership-sync.js'

const stamp = () => toDbUnixSeconds(nowUnixSeconds())

type GroupBinding = {
  id: string
  tenantId: string
  teamspaceId: string
  orgGroupId: string
  teamspace: { allowGuests: boolean; tenant: { organizationId: string } }
}
type TeamBinding = {
  id: string
  tenantId: string
  teamspaceId: string
  teamId: string
  teamspace: { allowGuests: boolean; tenant: { organizationId: string } }
}
const errorMessage = (error: unknown) =>
  error instanceof Error
    ? error.message.slice(0, 1000)
    : 'Teamspace reconciliation failed.'

async function markGroupFailure(binding: GroupBinding, error: unknown) {
  await prisma.docsTeamspaceGroupBinding.updateMany({
    where: { id: binding.id, status: 'active' },
    data: {
      lastSyncStatus: 'failed',
      lastSyncError: errorMessage(error),
      updatedAt: stamp(),
    },
  })
}
async function markTeamFailure(binding: TeamBinding, error: unknown) {
  await prisma.docsTeamspaceTeamBinding.updateMany({
    where: { id: binding.id, status: 'active' },
    data: {
      lastSyncStatus: 'failed',
      lastSyncError: errorMessage(error),
    },
  })
}
async function syncGroup(
  binding: GroupBinding,
  people: CoreTeamPerson[],
  membershipIds: readonly string[]
) {
  const sync = await applyDocsTeamspaceMembershipSnapshot({
    tenantId: binding.tenantId,
    teamspaceId: binding.teamspaceId,
    sourceType: 'org_group',
    sourceId: binding.orgGroupId,
    membershipIds,
    allowGuests: binding.teamspace.allowGuests,
    people,
  })
  await prisma.docsTeamspaceGroupBinding.update({
    where: { id: binding.id },
    data: {
      lastSyncedAt: stamp(),
      lastSyncStatus: 'success',
      lastSyncError: null,
      updatedAt: stamp(),
    },
  })
  return sync
}
async function syncTeam(
  binding: TeamBinding,
  people: CoreTeamPerson[],
  membershipIds: readonly string[]
) {
  const sync = await applyDocsTeamspaceMembershipSnapshot({
    tenantId: binding.tenantId,
    teamspaceId: binding.teamspaceId,
    sourceType: 'team_link',
    sourceId: binding.teamId,
    membershipIds,
    allowGuests: binding.teamspace.allowGuests,
    people,
  })
  await prisma.docsTeamspaceTeamBinding.update({
    where: { id: binding.id },
    data: {
      lastSyncedAt: stamp(),
      lastSyncStatus: 'success',
      lastSyncError: null,
    },
  })
  return sync
}

/** Reconcile Teamspace navigation provenance from complete Core/Projects snapshots. */
export async function reconcileDocsTeamspaceBindings() {
  const [groupBindings, teamBindings] = await Promise.all([
    prisma.docsTeamspaceGroupBinding.findMany({
      where: { status: 'active', teamspace: { status: 'active' } },
      include: {
        teamspace: {
          select: {
            allowGuests: true,
            tenant: { select: { organizationId: true } },
          },
        },
      },
      orderBy: [
        { tenantId: 'asc' },
        { orgGroupId: 'asc' },
        { teamspaceId: 'asc' },
      ],
    }) as Promise<GroupBinding[]>,
    prisma.docsTeamspaceTeamBinding.findMany({
      where: {
        status: 'active',
        teamspace: { status: 'active' },
        team: { status: 'active' },
      },
      include: {
        teamspace: {
          select: {
            allowGuests: true,
            tenant: { select: { organizationId: true } },
          },
        },
      },
      orderBy: [{ tenantId: 'asc' }, { teamId: 'asc' }, { teamspaceId: 'asc' }],
    }) as Promise<TeamBinding[]>,
  ])
  const organizations = new Map<
    string,
    { groups: GroupBinding[]; teams: TeamBinding[] }
  >()
  for (const binding of groupBindings) {
    const organizationId = binding.teamspace.tenant.organizationId
    const current = organizations.get(organizationId) ?? {
      groups: [],
      teams: [],
    }
    current.groups.push(binding)
    organizations.set(organizationId, current)
  }
  for (const binding of teamBindings) {
    const organizationId = binding.teamspace.tenant.organizationId
    const current = organizations.get(organizationId) ?? {
      groups: [],
      teams: [],
    }
    current.teams.push(binding)
    organizations.set(organizationId, current)
  }

  const result = {
    groupBindingsScanned: groupBindings.length,
    teamBindingsScanned: teamBindings.length,
    groupBindingsSynced: 0,
    teamBindingsSynced: 0,
    failed: 0,
    skipped: 0,
  }
  for (const [organizationId, bindings] of organizations) {
    let people: CoreTeamPerson[]
    try {
      const flags = await resolveTeamFlags(organizationId)
      if (!flags.has('projects_teamspaces')) {
        result.skipped += bindings.groups.length + bindings.teams.length
        continue
      }
      people = await loadCoreTeamPeople(organizationId)
    } catch (error) {
      await Promise.all([
        ...bindings.groups.map((binding) => markGroupFailure(binding, error)),
        ...bindings.teams.map((binding) => markTeamFailure(binding, error)),
      ])
      result.failed += bindings.groups.length + bindings.teams.length
      continue
    }

    const byGroup = new Map<string, GroupBinding[]>()
    for (const binding of bindings.groups) {
      const rows = byGroup.get(binding.orgGroupId) ?? []
      rows.push(binding)
      byGroup.set(binding.orgGroupId, rows)
    }
    for (const [groupId, rows] of byGroup) {
      let membershipIds: string[]
      try {
        membershipIds = (await readCoreGroupSnapshot(organizationId, groupId))
          .membershipIds
      } catch (error) {
        await Promise.all(
          rows.map((binding) => markGroupFailure(binding, error))
        )
        result.failed += rows.length
        continue
      }
      for (const binding of rows) {
        try {
          await syncGroup(binding, people, membershipIds)
          result.groupBindingsSynced += 1
        } catch (error) {
          await markGroupFailure(binding, error)
          result.failed += 1
        }
      }
    }

    const teamIds = [
      ...new Set(bindings.teams.map((binding) => binding.teamId)),
    ]
    const memberships = teamIds.length
      ? await prisma.teamMembership.findMany({
          where: {
            tenantId: bindings.teams[0]?.tenantId,
            teamId: { in: teamIds },
            status: 'active',
            sources: { some: {} },
          },
          select: { teamId: true, membershipId: true },
        })
      : []
    const teamMembers = new Map<string, string[]>()
    for (const membership of memberships) {
      const rows = teamMembers.get(membership.teamId) ?? []
      rows.push(membership.membershipId)
      teamMembers.set(membership.teamId, rows)
    }
    for (const binding of bindings.teams) {
      try {
        await syncTeam(binding, people, teamMembers.get(binding.teamId) ?? [])
        result.teamBindingsSynced += 1
      } catch (error) {
        await markTeamFailure(binding, error)
        result.failed += 1
      }
    }
  }
  return result
}
