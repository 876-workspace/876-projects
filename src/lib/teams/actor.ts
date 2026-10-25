import 'server-only'

import { cache } from 'react'
import { getWorkspace } from '@/lib/clients/workspace'

const resolveCached = cache(async (organizationId: string, userId: string) => {
  const workspace = await getWorkspace()
  const result = await workspace.members.list(organizationId)
  if (result.error || !result.data) return null

  const matches = result.data.data.filter(
    (membership) =>
      membership.user_id === userId && membership.status === 'active'
  )
  return matches.length === 1 ? matches[0].id : null
})

/** Resolve the signed-in user's organization Membership for the trusted API adapter. */
export async function resolveTeamActorMembershipId(
  organizationId: string,
  userId: string
): Promise<string | null> {
  return resolveCached(organizationId, userId)
}
