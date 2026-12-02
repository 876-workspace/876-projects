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
  return (
    <ReviewPanel
      reviews={reviews.data}
      findings={findings.data}
      canWrite={canWrite}
    />
  )
}
