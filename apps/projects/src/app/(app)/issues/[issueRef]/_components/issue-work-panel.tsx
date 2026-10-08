'use client'

import type { Issue } from '@876/projects/contracts'
import { Button } from '@876/ui/button'
import Link from 'next/link'
import { useState } from 'react'

import { IssueRefRow, RailSection } from '@876/projects-ui/issue-rail'

export function IssueWorkPanel({
  issue,
  parentIssue,
  subIssues,
  canEdit,
}: {
  issue: Issue
  parentIssue: Issue | null
  subIssues: readonly Issue[]
  canEdit: boolean
}) {
  const [showAll, setShowAll] = useState(false)
  const isContainer = (issue.type?.hierarchyLevel ?? 0) > 1
  const completed = subIssues.filter(
    (subIssue) => subIssue.state?.category === 'completed'
  ).length
  const summary = subIssues.length
    ? `${completed} of ${subIssues.length} done`
    : parentIssue
      ? 'Parent linked'
      : 'None'
  const visibleSubIssues = showAll ? subIssues : subIssues.slice(0, 5)

  return (
    <RailSection
      title="Work"
      summary={summary}
      defaultOpen={Boolean(parentIssue || (subIssues.length && !isContainer))}
    >
      <div className="space-y-2.5">
        <dl className="grid grid-cols-[64px_minmax(0,1fr)] gap-x-3 gap-y-2 text-xs">
          <dt className="text-muted-foreground">Parent</dt>
          <dd className="min-w-0">
            {parentIssue ? (
              <Link
                href={`/issues/${encodeURIComponent(parentIssue.identifier)}`}
                title={`${parentIssue.identifier} — ${parentIssue.title}`}
                className="flex min-w-0 gap-1 hover:underline"
              >
                <span className="text-info shrink-0 font-mono">
                  {parentIssue.identifier}
                </span>
                <span className="text-muted-foreground truncate">
                  — {parentIssue.title}
                </span>
              </Link>
            ) : (
              <span className="text-muted-foreground">—</span>
            )}
          </dd>
          <dt className="text-muted-foreground">Phase</dt>
          <dd className={issue.milestone ? '' : 'text-muted-foreground'}>
            {issue.milestone?.name ?? 'No phase'}
          </dd>
        </dl>
        {subIssues.length && !isContainer ? (
          <>
            <div
              role="progressbar"
              aria-label="Sub-items completed"
              aria-valuemin={0}
              aria-valuemax={subIssues.length}
              aria-valuenow={completed}
              className="bg-muted h-1.5 overflow-hidden rounded-full"
            >
              <div
                className="bg-success h-full rounded-full"
                style={{ width: `${(completed / subIssues.length) * 100}%` }}
              />
            </div>
            <p className="text-muted-foreground text-xs">{summary}</p>
            <div className="space-y-0.5">
              {visibleSubIssues.map((subIssue) => (
                <IssueRefRow
                  key={subIssue.id}
                  identifier={subIssue.identifier}
                  title={subIssue.title}
                  href={`/issues/${encodeURIComponent(subIssue.identifier)}`}
                  stateCategory={subIssue.state?.category ?? 'todo'}
                  stateName={subIssue.state?.name ?? subIssue.status}
                />
              ))}
            </div>
            {subIssues.length > 5 ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowAll((value) => !value)}
                className="text-info h-8 px-1"
              >
                {showAll ? 'Show fewer' : `Show ${subIssues.length - 5} more`}
              </Button>
            ) : null}
          </>
        ) : isContainer ? (
          <p className="text-muted-foreground text-xs">
            Child work is grouped by Phase in the Overview.
          </p>
        ) : (
          <p className="text-muted-foreground text-xs">No sub-items.</p>
        )}
        {canEdit ? (
          <Link
            href={`/issues/new?parent=${encodeURIComponent(issue.identifier)}`}
            className="text-info inline-flex h-8 items-center rounded-md px-1 text-xs hover:underline"
          >
            ＋ Add sub-item
          </Link>
        ) : null}
      </div>
    </RailSection>
  )
}
