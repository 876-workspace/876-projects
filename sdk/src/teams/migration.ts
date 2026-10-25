import {
  resolveHistoricalIdentity,
  type IdentityDirectory,
} from './identity-audit.js'

export type LegacyTeamMigrationProject = {
  id: string
  name: string
  key: string
  slug: string
  nextIssueNumber: number
  leadUserId: string | null
  members: readonly { userId: string; role: string }[]
  issues: readonly { id: string; number: number; identifier: string }[]
}
/** A diagnostic plan only: no writes and no mechanical historical-actor conversion. */
export function planProjectTeamMigration(
  project: LegacyTeamMigrationProject,
  directory: IdentityDirectory,
  eligible: readonly {
    membershipId: string
    active: boolean
    memberType: 'member' | 'guest' | 'unknown'
  }[]
) {
  const blockers: string[] = []
  const collaborators = new Map<string, 'lead' | 'editor' | 'viewer'>()
  const teamMembers = new Map<string, 'owner' | 'member'>()
  const ranks = { viewer: 0, editor: 1, lead: 2 }
  for (const row of project.members) {
    const identity = resolveHistoricalIdentity(row.userId, directory)
    if (!identity.membershipId) {
      blockers.push(`ProjectMember:${row.userId}: cannot resolve Membership`)
      continue
    }
    const role =
      row.role === 'lead'
        ? 'lead'
        : row.role === 'member'
          ? 'editor'
          : row.role === 'viewer'
            ? 'viewer'
            : null
    if (!role) {
      blockers.push(`ProjectMember:${row.userId}: unknown role ${row.role}`)
      continue
    }
    const previous = collaborators.get(identity.membershipId)
    if (!previous || ranks[role] > ranks[previous])
      collaborators.set(identity.membershipId, role)
    if (row.role === 'viewer') continue
    const person = eligible.find(
      (p) => p.membershipId === identity.membershipId
    )
    if (!person || person.memberType === 'unknown') {
      blockers.push(`ProjectMember:${row.userId}: member type unavailable`)
      continue
    }
    // Guests can retain explicit collaboration but cannot acquire a migration Team source by default.
    if (person.memberType === 'guest') {
      blockers.push(
        `ProjectMember:${row.userId}: guest access requires explicit allowGuests review`
      )
      continue
    }
    const nextRole = row.role === 'lead' ? 'owner' : 'member'
    if (teamMembers.get(identity.membershipId) !== 'owner')
      teamMembers.set(identity.membershipId, nextRole)
  }
  const activeOwners = [...teamMembers].filter(
    ([id, role]) =>
      role === 'owner' &&
      eligible.some(
        (p) => p.membershipId === id && p.active && p.memberType === 'member'
      )
  )
  if (!activeOwners.length)
    blockers.push(
      'Generated active Team has no eligible active owner; explicit recovery is required'
    )
  let leadMembershipId: string | null = null
  if (project.leadUserId) {
    leadMembershipId = resolveHistoricalIdentity(
      project.leadUserId,
      directory
    ).membershipId
    if (!leadMembershipId)
      blockers.push(
        `Project.leadUserId:${project.leadUserId}: cannot resolve Membership`
      )
  }
  const maxExistingNumber = project.issues.reduce(
    (max, i) =>
      i.identifier.startsWith(`${project.key}-`)
        ? Math.max(max, i.number)
        : max,
    0
  )
  if (
    !Number.isSafeInteger(project.nextIssueNumber) ||
    project.nextIssueNumber <= maxExistingNumber
  )
    blockers.push(
      `Counter ${project.nextIssueNumber} must exceed existing prefix number ${maxExistingNumber}`
    )
  return {
    projectId: project.id,
    team: {
      name: project.name,
      key: project.key,
      slug: project.slug,
      nextIssueNumber: project.nextIssueNumber,
      accessMode: 'open' as const,
    },
    leadMembershipId,
    collaborators: [...collaborators].map(([membershipId, role]) => ({
      membershipId,
      role,
    })),
    memberships: [...teamMembers].map(([membershipId, role]) => ({
      membershipId,
      role,
      sourceType: 'migration' as const,
      sourceId: project.id,
    })),
    issues: project.issues.map((i) => ({
      id: i.id,
      identifier: i.identifier,
      number: i.number,
    })),
    blockers,
    ready: blockers.length === 0,
  }
}
