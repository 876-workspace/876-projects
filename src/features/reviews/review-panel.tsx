import { StatusChip } from '@/design-system/data/status-dot'
import { Markdown } from '@/components/ui/components/markdown'
import type { ExecutionReview, ReviewFinding } from '@876/projects/reviews'
import { FindingContextProvider } from './finding-context'
import { FindingList } from './finding-list'
import { VERDICT_LABEL, VERDICT_TONE, formatReviewDate } from './review-labels'

function reviewer(review: ExecutionReview): string {
  if (review.provenance === 'imported') return 'imported'
  return review.reviewerUserId ?? review.reviewerExecutionId ?? 'imported'
}

/** Reviews of one Execution with their findings. "Not reviewed" when none. */
export function ReviewPanel({
  reviews,
  findings,
  canWrite,
}: {
  reviews: ExecutionReview[]
  findings: ReviewFinding[]
  canWrite: boolean
}) {
  if (reviews.length === 0)
    return <p className="text-fg text-small">Not reviewed</p>
  return (
    <FindingContextProvider value={{ findings, canRead: true }}>
      <ul aria-label="Reviews" className="flex flex-col gap-4">
        {[...reviews]
          .sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id))
          .map((review) => (
            <li key={review.id} className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <StatusChip tone={VERDICT_TONE[review.verdict]}>
                  Verdict: {VERDICT_LABEL[review.verdict]}
                </StatusChip>
                <span className="text-fg-muted text-caption">
                  Reviewer: {reviewer(review)} ·{' '}
                  {formatReviewDate(review.createdAt)}
                </span>
              </div>
              {review.summaryMarkdown ? (
                <Markdown content={review.summaryMarkdown} />
              ) : null}
              <FindingList
                findings={findings.filter(
                  (finding) => finding.reviewId === review.id
                )}
                canWrite={canWrite}
              />
            </li>
          ))}
      </ul>
    </FindingContextProvider>
  )
}
