import 'server-only'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'

export const deliveryLibraryAccess = {
  module: 'delivery-library',
  permission: 'projects.view',
}

export async function resolveActionClient(
  organizationId: string,
  actorUserId: string
) {
  await requireAppAccess({
    ...deliveryLibraryAccess,
    permission: 'projects.edit',
  })
  const { orgId, userId } = await requireProjectsContext()
  if (orgId !== organizationId || userId !== actorUserId) return null
  const actorMembershipId = await resolveTeamActorMembershipId(orgId, userId)
  return {
    client: projects,
    organizationId: orgId,
    userId,
    ...(actorMembershipId ? { actorMembershipId } : {}),
  }
}
