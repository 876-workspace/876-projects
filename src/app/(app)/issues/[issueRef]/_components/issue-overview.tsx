import Link from 'next/link'
import type { Issue } from '@876/projects/contracts'
import { Markdown } from '@/components/ui/components/markdown'
import type { ReactNode } from 'react'
import { GOAL_LOWER } from '@/lib/goal-term'
import { IssueSubIssues } from './issue-sub-issues'
import { Section, SectionHeader } from '@/components/patterns/section'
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
}: {
  issue: Issue
  subIssues?: readonly Issue[]
  editHref?: string
  acceptanceCriteria?: ReactNode
  canEdit?: boolean
}) {
  const goalWord = GOAL_LOWER
  const isContainer = (issue.type?.hierarchyLevel ?? 0) > 1
  const completed = subIssues.filter(
    (subIssue) => subIssue.state?.category === 'completed'
  ).length
  const active = subIssues.filter(
    (subIssue) => subIssue.state?.category === 'in-progress'
  ).length
  const blocked = subIssues.filter((subIssue) => subIssue.blocked).length

  return (
    <div className="space-y-5">
      {isContainer ? (
        <Section aria-label="Container work summary" className="min-w-0">
          <SectionHeader
            title="Progress"
            detail={
              subIssues.length
                ? `${completed} / ${subIssues.length} complete · ${Math.round((completed / subIssues.length) * 100)}%`
                : 'No child work yet'
            }
          />
          <Card>
            <CardContent>
              {subIssues.length ? (
                <div
                  role="progressbar"
                  aria-label="Child work completed"
                  aria-valuemin={0}
                  aria-valuemax={subIssues.length}
                  aria-valuenow={completed}
                  className="bg-filled mt-2 h-1.5 overflow-hidden rounded-full"
                >
                  <div
                    className="bg-good h-full rounded-full"
                    style={{
                      width: `${(completed / subIssues.length) * 100}%`,
                    }}
                  />
                </div>
              ) : null}
              <ul className="text-fg-muted text-caption mt-3 flex flex-wrap gap-x-4 gap-y-1">
                <li className="text-good">{completed} done</li>
                <li className="text-info">{active} active</li>
                {blocked ? (
                  <li className="text-warn">{blocked} blocked</li>
                ) : null}
              </ul>
              <IssueSubIssues
                issue={issue}
                subIssues={subIssues}
                goalWord={goalWord}
                canEdit={canEdit}
              />
            </CardContent>
          </Card>
        </Section>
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
                  <Markdown content={issue.description} />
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
