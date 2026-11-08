import 'server-only'

import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import type { HostedPageProps } from './extension-types'

type Common = Omit<HostedPageProps, 'path' | 'projectId'>

/**
 * Resolves the data props every hosted page receives. Call only after the
 * catch-all segment has run `requireAppAccess` for the page.
 */
export async function resolveHostedPageProps(
  searchParams: Promise<HostedPageProps['searchParams']>
): Promise<Common> {
  const { orgId, userId } = await requireProjectsContext()
  const membershipId = await resolveTeamActorMembershipId(orgId, userId)
  return {
    organizationId: orgId,
    userId,
    ...(membershipId ? { actorMembershipId: membershipId } : {}),
    searchParams: Object.freeze({ ...(await searchParams) }),
    client: projects,
  }
}
