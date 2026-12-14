import { loadMemberLabels } from '@/features/projects/member-labels'
import { loadActivityAgentMap } from '@/features/projects/load-activity-agents'
import { activityAgentLabels } from '@/features/projects/activity-agent'
import { loadExecutionReviews } from './load-review-data'
import { ReviewPanel } from './review-panel'
import { Callout } from '@/design-system/data/callout'

export async function ExecutionReviewSection({
  orgId,
  executionId,
  canWrite,
}: {
  orgId: string
  executionId: string
  canWrite: boolean
}) {
  const { reviews, findings } = await loadExecutionReviews(orgId, executionId)
  if (reviews.error || findings.error)
    return (
      <Callout tone="negative" role="alert" label="Review unavailable">
        {(reviews.error ?? findings.error)?.message ?? ''}
      </Callout>
    )
  const memberships = reviews.data.some((review) => review.reviewerUserId)
    ? await loadMemberLabels(orgId).catch(() => null)
    : null
  const agents = await loadActivityAgentMap(
    orgId,
    reviews.data.map((review) => review.reviewerExecutionId)
  )
  return (
    <ReviewPanel
      reviews={reviews.data}
      userLabels={memberships?.labels}
      agentLabels={activityAgentLabels(agents)}
      findings={findings.data}
      canWrite={canWrite}
    />
  )
}
