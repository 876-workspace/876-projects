import { prisma } from './teams.repository.js'
import * as teams from './teams.service.js'
import {
  loadCoreTeamPeople,
  resolveTeamFlags,
  type CoreTeamPerson,
} from '../../platform/team-identity.js'
import { readCoreGroupSnapshot } from '../../platform/core-groups.js'

type Binding = {
  id: string
  tenantId: string
  teamId: string
  orgGroupId: string
  team: { status: string; tenant: { organizationId: string } }
}

function errorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : 'Core Group reconciliation failed.'
}

/**
 * Reconcile additive Group bindings from complete Core snapshots. Snapshot
 * reads are fanned out once per organization/Group, and no membership source
 * is changed until all pages for that snapshot have been read successfully.
 */
export async function reconcileTeamGroupBindings() {
  const bindings = (await prisma.teamGroupBinding.findMany({
    where: { status: 'active', team: { status: 'active' } },
    include: {
      team: {
        select: { status: true, tenant: { select: { organizationId: true } } },
      },
    },
    orderBy: [{ tenantId: 'asc' }, { orgGroupId: 'asc' }, { teamId: 'asc' }],
  })) as Binding[]
  const byOrganization = new Map<string, Binding[]>()
  for (const binding of bindings) {
    const organizationId = binding.team.tenant.organizationId
    const rows = byOrganization.get(organizationId) ?? []
    rows.push(binding)
    byOrganization.set(organizationId, rows)
  }

  const result = {
    scanned: bindings.length,
    succeeded: 0,
    failed: 0,
    skipped: 0,
  }
  for (const [organizationId, organizationBindings] of byOrganization) {
    let people: CoreTeamPerson[]
    try {
      const flags = await resolveTeamFlags(organizationId)
      if (!flags.has('projects_team_group_sync')) {
        result.skipped += organizationBindings.length
        continue
      }
      people = await loadCoreTeamPeople(organizationId)
    } catch (error) {
      for (const binding of organizationBindings) {
        await teams.markGroupBindingSyncFailedFromSystem(
          binding.tenantId,
          binding.teamId,
          binding.id,
          errorMessage(error)
        )
        result.failed += 1
      }
      continue
    }

    const byGroup = new Map<string, Binding[]>()
    for (const binding of organizationBindings) {
      const rows = byGroup.get(binding.orgGroupId) ?? []
      rows.push(binding)
      byGroup.set(binding.orgGroupId, rows)
    }
    for (const [groupId, groupBindings] of byGroup) {
      let snapshot
      try {
        snapshot = await readCoreGroupSnapshot(organizationId, groupId)
      } catch (error) {
        for (const binding of groupBindings) {
          await teams.markGroupBindingSyncFailedFromSystem(
            binding.tenantId,
            binding.teamId,
            binding.id,
            errorMessage(error)
          )
          result.failed += 1
        }
        continue
      }
      for (const binding of groupBindings) {
        try {
          const applied = await teams.syncGroupBindingFromSystem(
            binding.tenantId,
            binding.teamId,
            binding.id,
            snapshot,
            people
          )
          if (applied.skipped) result.skipped += 1
          else result.succeeded += 1
        } catch (error) {
          await teams.markGroupBindingSyncFailedFromSystem(
            binding.tenantId,
            binding.teamId,
            binding.id,
            errorMessage(error)
          )
          result.failed += 1
        }
      }
    }
  }
  return result
}
