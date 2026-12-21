import {
  publicSharingPolicySchema,
  type PublicSharingPolicy,
} from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'

const policyFields = {
  publicSharingMode: true,
  publicSharingTeamIds: true,
} as const
type Fields = { publicSharingMode: string; publicSharingTeamIds: string[] }

function policy(fields: Fields) {
  return publicSharingPolicySchema.safeParse({
    mode: fields.publicSharingMode,
    teamIds: fields.publicSharingTeamIds,
  })
}

export async function retrievePolicy(
  organizationId: string
): Promise<ServiceResult<PublicSharingPolicy>> {
  const row = await prisma.tenant.findUnique({
    where: { organizationId },
    select: policyFields,
  })
  if (!row) return { data: null, error: getError('projects/tenant-not-found') }
  const parsed = policy(row)
  return parsed.success
    ? { data: parsed.data, error: null }
    : { data: null, error: getError('projects/invalid-request') }
}

export async function setPolicy(
  organizationId: string,
  value: PublicSharingPolicy
): Promise<ServiceResult<PublicSharingPolicy>> {
  return prisma.$transaction(async (tx) => {
    const tenant = await tx.tenant.findUnique({
      where: { organizationId },
      select: { id: true },
    })
    if (!tenant)
      return { data: null, error: getError('projects/tenant-not-found') }
    if (value.mode === 'approved-lead-teams') {
      const count = await tx.team.count({
        where: {
          tenantId: tenant.id,
          id: { in: value.teamIds },
          status: 'active',
          retiredAt: null,
        },
      })
      if (count !== value.teamIds.length)
        return {
          data: null,
          error: getError('projects/public-sharing-teams-invalid', {
            param: 'teamIds',
          }),
        }
    }
    await tx.tenant.update({
      where: { id: tenant.id },
      data: {
        publicSharingMode: value.mode,
        publicSharingTeamIds: value.teamIds,
      },
    })
    return { data: value, error: null }
  })
}

/**
 * Shared guard for anonymous HTML and every feed, plus enabling publication.
 * A contributor Team, a retired Team or ambiguous lead assignment never
 * grants an exception. The resource still independently opts in to publishing.
 */
export async function canSharePublicly(
  tenantId: string,
  projectId: string
): Promise<boolean> {
  const row = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: policyFields,
  })
  if (!row) return false
  const parsed = policy(row)
  if (!parsed.success || parsed.data.mode === 'off') return false
  // Narrow on the one mode that carries Teams; the remaining mode is `allow`.
  if (parsed.data.mode !== 'approved-lead-teams') return true
  const leads = await prisma.projectTeam.findMany({
    where: { tenantId, projectId, role: 'lead' },
    select: {
      teamId: true,
      team: { select: { status: true, retiredAt: true } },
    },
    take: 2,
  })
  const lead = leads[0]
  return (
    leads.length === 1 &&
    lead?.team.status === 'active' &&
    lead.team.retiredAt === null &&
    parsed.data.teamIds.includes(lead.teamId)
  )
}
