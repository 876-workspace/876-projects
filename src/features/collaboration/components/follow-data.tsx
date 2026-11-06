import { projects } from '@/lib/clients/projects'

import { FollowButton } from './follow-button.js'
import type { FollowSubjectType } from '@/types/collaboration'

/**
 * Loads the acting user's follow state, then renders the switch.
 *
 * Follow state is personal, so the check filters the subject's followers
 * to the acting user rather than exposing the follower list.
 */
export async function FollowData({
  orgId,
  userId,
  subjectType,
  subjectId,
}: {
  orgId: string
  userId: string
  subjectType: FollowSubjectType
  subjectId: string
}) {
  const result = await projects.followers.list(orgId, {
    subjectType,
    subjectId,
    userId,
    limit: 1,
  })
  if (result.error || !result.data)
    return <span role="alert">Could not load follow status.</span>
  const following = result.data.data.some((follower) => follower.userId === userId)

  return (
    <FollowButton
      subjectType={subjectType}
      subjectId={subjectId}
      initialFollowing={following}
    />
  )
}
