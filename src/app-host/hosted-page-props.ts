import 'server-only'

import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { registerHostedActionClient } from '@/app-host/extensions'
import type { HostedPageProps } from './extension-types'

// Registered at module load so hosted server actions, which run in their own
// request without a page render, can reach the session-scoped client.
registerHostedActionClient(async () => projects)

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
