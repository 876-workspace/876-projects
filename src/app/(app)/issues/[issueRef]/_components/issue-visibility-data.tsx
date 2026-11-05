import { SubscribeButton } from '@/features/collaboration/components/subscribe-button'

/**
 * Personal Subscribe action for the issue header. The button loads and
 * writes the acting user's subscription through the permission-checked
 * subscription route.
 */
export function IssueVisibilityData({
  issueRef,
  className,
}: {
  issueRef: string
  className?: string
}) {
  return (
    <SubscribeButton
      subjectType="work-item"
      subjectId={issueRef}
      className={className}
    />
  )
}
