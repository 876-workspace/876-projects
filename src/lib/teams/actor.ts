import 'server-only'

import { getAccessStart } from '@/lib/auth/access-start'

/**
 * The signed-in user's organization Membership for the trusted API adapter. It
 * is the person's own routing membership, which carries the same id as their
 * row in the organization's member list.
 */
export async function resolveTeamActorMembershipId(
  organizationId: string,
  userId: string
): Promise<string | null> {
  const start = await getAccessStart()
  if (start.error || start.data.user.id !== userId) return null

  const matches = start.data.memberships.filter(
    (membership) =>
      membership.organization.id === organizationId &&
      membership.status === 'active'
  )
  return matches.length === 1 ? matches[0].id : null
}
