import type { Prisma } from '../../db/generated/prisma/client.js'
import { generateId } from '../../platform/ids.js'

/** Roster roles, strongest first. */
export const PROJECT_ROSTER_ROLES = ['lead', 'editor', 'member', 'viewer'] as const
export type ProjectRosterRole = (typeof PROJECT_ROSTER_ROLES)[number]

/** The role when it is a canonical roster role; anything else grants nothing. */
export function validRosterRole(
  role: string | null | undefined
): ProjectRosterRole | null {
  return (PROJECT_ROSTER_ROLES as readonly string[]).includes(role ?? '')
    ? (role as ProjectRosterRole)
    : null
}

/** The strongest canonical role among a person's roster rows, or null. */
export function strongestRosterRole(
  roles: Iterable<string | null | undefined>
): ProjectRosterRole | null {
  let best: ProjectRosterRole | null = null
  for (const role of roles) {
    const valid = validRosterRole(role)
    if (
      valid &&
      (best === null ||
        PROJECT_ROSTER_ROLES.indexOf(valid) < PROJECT_ROSTER_ROLES.indexOf(best))
    )
      best = valid
  }
  return best
}

/** Roles that may change a project's records. A viewer reads only. */
export const WRITABLE_ROSTER_ROLES: ReadonlySet<string> = new Set([
  'lead',
  'editor',
  'member',
])

export type RosterPerson = {
  userId?: string | null
  membershipId?: string | null
}

/** The roster rows that name this person, by Core user or Core membership. */
export function rosterPersonWhere(person: RosterPerson) {
  const keys: Prisma.ProjectMemberWhereInput[] = []
  if (person.userId) keys.push({ userId: person.userId })
  if (person.membershipId) keys.push({ membershipId: person.membershipId })
  return keys
}

/**
 * The single writer for one roster row. A person is named by Core user,
 * Core membership, or both; rows that name the same person are one row, so a
 * person never holds two roles on a project.
 */
export async function upsertRosterPerson(
  tx: Prisma.TransactionClient,
  params: {
    tenantId: string
    projectId: string
    person: RosterPerson
    role: string
    createdAt: bigint
  }
) {
  const { tenantId, projectId, person, role, createdAt } = params
  const keys = rosterPersonWhere(person)
  if (keys.length === 0) throw new Error('A roster row needs a user or a membership.')
  const found = await tx.projectMember.findMany({
    where: { tenantId, projectId, OR: keys },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  const [keep, ...extra] = found
  if (extra.length > 0)
    await tx.projectMember.deleteMany({
      where: { tenantId, id: { in: extra.map((row) => row.id) } },
    })
  if (!keep)
    return tx.projectMember.create({
      data: {
        id: generateId('projectMember'),
        tenantId,
        projectId,
        userId: person.userId ?? null,
        membershipId: person.membershipId ?? null,
        role,
        createdAt,
      },
    })
  return tx.projectMember.update({
    where: { id: keep.id },
    data: {
      role,
      userId: person.userId ?? keep.userId,
      membershipId: person.membershipId ?? keep.membershipId,
    },
  })
}
