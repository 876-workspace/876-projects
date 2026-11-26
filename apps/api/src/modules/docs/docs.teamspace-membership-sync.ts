import type { CoreTeamPerson } from '../../platform/team-identity.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'

const stamp = () => toDbUnixSeconds(nowUnixSeconds())

type SourceType = 'team_link' | 'org_group'
type Transaction = Parameters<Parameters<typeof prisma.$transaction>[0]>[0]

function eligible(person: CoreTeamPerson, allowGuests: boolean) {
  return (
    person.status === 'active' &&
    person.projectsAccess &&
    (person.memberType === 'member' ||
      (allowGuests && person.memberType === 'guest'))
  )
}

/** Apply one fully-read upstream snapshot atomically, preserving other sources. */
export async function applyDocsTeamspaceMembershipSnapshot(input: {
  tenantId: string
  teamspaceId: string
  sourceType: SourceType
  sourceId: string
  membershipIds: readonly string[]
  allowGuests: boolean
  people: readonly CoreTeamPerson[]
}) {
  const valid = new Set(
    input.people
      .filter((person) => eligible(person, input.allowGuests))
      .map((person) => person.membershipId)
  )
  const desired = new Set(input.membershipIds.filter((id) => valid.has(id)))

  return prisma.$transaction(async (tx: Transaction) => {
    await tx.$queryRaw`SELECT id FROM projects_docs_teamspaces WHERE tenant_id = ${input.tenantId} AND id = ${input.teamspaceId} FOR UPDATE`
    const teamspace = await tx.docsTeamspace.findFirst({
      where: {
        id: input.teamspaceId,
        tenantId: input.tenantId,
        status: 'active',
      },
      select: { id: true },
    })
    if (!teamspace) throw new Error('Docs Teamspace is no longer active.')

    const existing = await tx.docsTeamspaceMembershipSource.findMany({
      where: {
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        teamspaceMembership: {
          tenantId: input.tenantId,
          teamspaceId: input.teamspaceId,
        },
      },
      include: { teamspaceMembership: true },
    })
    const existingIds = new Set(
      existing.map((source) => source.teamspaceMembership.membershipId)
    )
    const now = stamp()

    for (const source of existing) {
      if (!desired.has(source.teamspaceMembership.membershipId))
        await tx.docsTeamspaceMembershipSource.delete({
          where: { id: source.id },
        })
    }

    for (const membershipId of desired) {
      const member = await tx.docsTeamspaceMembership.upsert({
        where: {
          teamspaceId_membershipId: {
            teamspaceId: input.teamspaceId,
            membershipId,
          },
        },
        create: {
          id: generateId('docsTeamspaceMembership'),
          tenantId: input.tenantId,
          teamspaceId: input.teamspaceId,
          membershipId,
          status: 'active',
          createdAt: now,
          updatedAt: now,
        },
        update: { status: 'active', updatedAt: now },
      })
      await tx.docsTeamspaceMembershipSource.upsert({
        where: {
          membershipId_sourceType_sourceId: {
            membershipId: member.id,
            sourceType: input.sourceType,
            sourceId: input.sourceId,
          },
        },
        create: {
          id: generateId('docsTeamspaceMembershipSource'),
          tenantId: member.tenantId,
          membershipId: member.id,
          sourceType: input.sourceType,
          sourceId: input.sourceId,
          createdAt: now,
        },
        update: {},
      })
    }

    const stale = existing.filter(
      (source) => !desired.has(source.teamspaceMembership.membershipId)
    )
    let retainedByOtherSource = 0
    for (const source of stale) {
      const remaining = await tx.docsTeamspaceMembershipSource.count({
        where: { membershipId: source.membershipId },
      })
      if (!remaining) {
        await tx.docsTeamspaceMembership.update({
          where: { id: source.membershipId },
          data: { status: 'inactive', updatedAt: now },
        })
      } else {
        retainedByOtherSource += 1
      }
    }

    return {
      added: [...desired].filter((id) => !existingIds.has(id)).length,
      removed: stale.length,
      retainedByOtherSource,
      skippedIneligible: input.membershipIds.length - desired.size,
    }
  })
}
