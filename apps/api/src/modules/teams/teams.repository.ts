import { prisma } from '../../db/index.js'
import { Prisma } from '../../db/generated/prisma/client.js'

export { prisma }
export type TeamTransaction = Prisma.TransactionClient

/** Team mutations share a tenant lock because provenance can span ancestors. */
export async function withLockedTeam<T>(
  tenantId: string,
  teamId: string,
  fn: (tx: TeamTransaction) => Promise<T>
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`WITH lock AS MATERIALIZED (SELECT pg_advisory_xact_lock(hashtext(${tenantId}), 876)) SELECT TRUE AS locked FROM lock`
    await tx.$queryRaw`SELECT id FROM projects_teams WHERE tenant_id = ${tenantId} AND id = ${teamId} FOR UPDATE`
    return fn(tx)
  })
}

/**
 * The Teams this Membership may know about. Authorization is in the query, so
 * private Teams stay undiscoverable whatever is asked of them.
 */
export async function visibleTeamsWhere(
  tenantId: string,
  membershipId: string,
  regularMember: boolean
): Promise<Prisma.TeamWhereInput> {
  const hierarchyReadable = await prisma.$queryRaw<Array<{ id: string }>>`
    WITH RECURSIVE ancestors AS (
      SELECT child.id AS child_id, child.parent_team_id AS parent_id,
        ARRAY[child.id, child.parent_team_id] AS path
      FROM projects_teams child
      WHERE child.tenant_id = ${tenantId} AND child.parent_team_id IS NOT NULL
      UNION ALL
      SELECT a.child_id, parent.parent_team_id, a.path || parent.parent_team_id
      FROM ancestors a
      JOIN projects_teams parent
        ON parent.tenant_id = ${tenantId} AND parent.id = a.parent_id
      WHERE parent.parent_team_id IS NOT NULL
        AND NOT parent.parent_team_id = ANY(a.path)
    )
    SELECT team.id
    FROM projects_teams team
    WHERE team.tenant_id = ${tenantId}
      AND (
        (
          team.visibility_under_private_parent = 'fully_private'
          AND EXISTS (
            SELECT 1 FROM projects_team_memberships own_membership
            WHERE own_membership.team_id = team.id
              AND own_membership.tenant_id = team.tenant_id
              AND own_membership.membership_id = ${membershipId}
              AND own_membership.status = 'active'
          )
        )
        OR (
          team.visibility_under_private_parent IS DISTINCT FROM 'fully_private'
          AND NOT EXISTS (
            SELECT 1
            FROM ancestors a
            JOIN projects_teams private_ancestor
              ON private_ancestor.tenant_id = ${tenantId}
             AND private_ancestor.id = a.parent_id
            WHERE a.child_id = team.id
              AND private_ancestor.access_mode = 'private'
              AND NOT EXISTS (
                SELECT 1 FROM projects_team_memberships parent_membership
                WHERE parent_membership.team_id = private_ancestor.id
                  AND parent_membership.tenant_id = private_ancestor.tenant_id
                  AND parent_membership.membership_id = ${membershipId}
                  AND parent_membership.status = 'active'
              )
          )
        )
      )
  `
  return {
    tenantId,
    id: { in: hierarchyReadable.map((team) => team.id) },
    OR: [
      ...(regularMember ? [{ accessMode: { in: ['open', 'closed'] } }] : []),
      {
        memberships: {
          some: { membershipId, status: 'active', sources: { some: {} } },
        },
      },
    ],
    ...(!regularMember ? { allowGuests: true } : {}),
  }
}

export async function listForPrincipal(
  tenantId: string,
  membershipId: string,
  options: {
    limit: number
    startingAfter?: string
    includeRetired: boolean
    regularMember: boolean
  }
) {
  const visible = await visibleTeamsWhere(
    tenantId,
    membershipId,
    options.regularMember
  )
  return prisma.team.findMany({
    where: {
      AND: [
        visible,
        options.includeRetired ? {} : { status: 'active' },
        options.startingAfter ? { id: { gt: options.startingAfter } } : {},
      ],
    },
    take: options.limit + 1,
    orderBy: { id: 'asc' },
  })
}
