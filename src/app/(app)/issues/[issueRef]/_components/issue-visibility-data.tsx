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
  following: boolean | null
  className?: string
}) {
  if (following === null)
    return (
      <span role="alert" className={className}>
        Could not load follow status.
      </span>
    )

  return (
    <FollowButton
      subjectType="work-item"
      subjectId={issueRef}
      initialFollowing={following}
      className={className}
    />
  )
}
