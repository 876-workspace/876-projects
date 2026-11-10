import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { loadExecutionReviews } from './load-review-data'
import { ReviewPanel } from './review-panel'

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
      <ProjectsNotice
        title="Review unavailable"
        description={(reviews.error ?? findings.error)?.message ?? ''}
      />
    )
  return (
    <ReviewPanel
      reviews={reviews.data}
      findings={findings.data}
      canWrite={canWrite}
    />
  )
}
