import type { Issue } from '@876/projects/contracts'
import { claimsSummary } from './issue-claim-label'

/** A line on a board card when an agent holds a live claim on the Issue. */
export function BoardClaim({ issue }: { issue: Pick<Issue, 'claims'> }) {
  const summary = claimsSummary(issue.claims, Math.floor(Date.now() / 1000))
  if (!summary) return null
  return (
    <p
      data-testid="board-claim"
      className="text-info text-caption mt-1 truncate"
      title={`Claimed by ${summary}`}
    >
      Claimed by {summary}
    </p>
  )
}
