import Link from 'next/link'
import { IssueSelectionAction } from '@/features/projects/components/issue-selection-action'
import type { Issue } from '@876/projects/contracts'
import { Markdown } from '@/components/ui/components/markdown'
import type { ReactNode } from 'react'
import { GOAL_LOWER } from '@/lib/goal-term'
import { IssueSubIssues } from './issue-sub-issues'
import { SubIssueProgress } from './sub-issue-progress'
import { InsightTile, InsightZeroSummary } from '@/design-system/insights'
import { Card, CardContent } from '@/design-system/data/card'

/**
 * Projects-native issue overview: container progress, description, and the
 * acceptance-criteria slot. Each grouping renders in its own card.
 */
export function IssueOverview({
  issue,
  subIssues = [],
  editHref,
  acceptanceCriteria,
  canEdit = true,
  selectionActor,
}: {
  issue: Issue
  subIssues?: readonly Issue[]
  editHref?: string
  acceptanceCriteria?: ReactNode
  canEdit?: boolean
  selectionActor?: { organizationId: string; viewerId: string }
}) {
  const goalWord = GOAL_LOWER
  const isContainer = (issue.type?.hierarchyLevel ?? 0) > 1
  const blocked = subIssues.filter((subIssue) => subIssue.blocked).length

  return (
    <div className="space-y-5">
      {isContainer ? (
        <section aria-label="Container work summary" className="min-w-0">
          <InsightTile title="Progress" state={{ kind: 'ready' }}>
            {subIssues.length ? (
              <>
                <SubIssueProgress
                  label="Child work completed"
                  subIssues={subIssues}
                />
                {blocked ? (
                  <p className="text-warn text-caption">{blocked} blocked</p>
                ) : null}
              </>
            ) : (
              <InsightZeroSummary>No child work yet</InsightZeroSummary>
            )}
            <IssueSubIssues
              issue={issue}
              subIssues={subIssues}
              goalWord={goalWord}
              canEdit={canEdit}
            />
          </InsightTile>
        </section>
      ) : null}
      {issue.summary ? (
        <p className="text-fg text-small max-w-[78ch] leading-6">
          {issue.summary}
        </p>
      ) : null}
      <section aria-label="Description" className="min-w-0">
        <Card>
          <CardContent>
            <details open className="group min-w-0">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
                <span className="text-fg text-heading leading-6 font-medium tracking-[-0.01em]">
                  Description
                </span>
                <span className="text-fg-muted text-xs group-open:hidden">
                  Expand
                </span>
                <span className="text-fg-muted hidden text-xs group-open:inline">
                  Collapse
                </span>
              </summary>
              <div className="text-small mt-3 max-w-[78ch] leading-6 break-words">
                {issue.description ? (
                  selectionActor ? (
                    <IssueSelectionAction
                      issueRef={issue.identifier}
                      {...selectionActor}
                    >
                      <Markdown content={issue.description} />
                    </IssueSelectionAction>
                  ) : (
                    <Markdown content={issue.description} />
                  )
                ) : (
                  <p className="text-fg-muted my-0">
                    No description yet.{' '}
                    {editHref ? (
                      <Link href={editHref} className="hover:underline">
                        Edit
                      </Link>
                    ) : null}
                  </p>
                )}
              </div>
            </details>
          </CardContent>
        </Card>
      </section>
      {acceptanceCriteria}
    </div>
  )
}
