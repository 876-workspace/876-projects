import { FollowButton } from '@/features/collaboration/components/follow-button'

/**
 * Personal follow action for the issue header.
 *
 * State is loaded by the parent server component and passed as plain
 * values, so this component stays synchronous: the toggle writes through
 * the permission-checked visibility route.
 */
export function IssueVisibilityData({
  issueRef,
  following,
  className,
}: {
  issueRef: string
  following: boolean
  className?: string
}) {
  return (
    <FollowButton
      subjectType="work-item"
      subjectId={issueRef}
      initialFollowing={following}
      className={className}
    />
  )
}
