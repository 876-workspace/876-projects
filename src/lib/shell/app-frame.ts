import 'server-only'

import { cache } from 'react'

import { projects } from '@/lib/clients/projects'
import { timed } from '@/lib/performance/server-timing'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'

/** The frame's one request, shared by the shell and any page that needs a part. */
export const readAppFrame = cache(async function readAppFrame(
  organizationId: string,
  userId: string
) {
  const actorMembershipId = await resolveTeamActorMembershipId(
    organizationId,
    userId
  )
  return timed('frame', () =>
    projects.appFrame.retrieve(organizationId, { userId, actorMembershipId })
  )
})
