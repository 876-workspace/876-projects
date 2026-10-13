'use client'

import Link from 'next/link'
import type { Issue } from '@876/projects/contracts'
import { useState } from 'react'

import {
  ProjectsIssueRefRow,
  ProjectsRailSection,
} from '@/design-system/layout/projects-rail'
import { termLabel } from '@876/projects/vocabulary'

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
  const milestoneNoun = termLabel('milestone')
  const milestoneLower = milestoneNoun.toLowerCase()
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
    <ProjectsRailSection
      title="Work"
      summary={summary}
      defaultOpen={Boolean(parentIssue || (subIssues.length && !isContainer))}
    >
      <div className="space-y-2.5">
        <dl className="grid grid-cols-[64px_minmax(0,1fr)] gap-x-3 gap-y-2 text-xs">
          <dt className="text-fg-muted">Parent</dt>
          <dd className="min-w-0">
            {parentIssue ? (
              <Link
                href={`/issues/${encodeURIComponent(parentIssue.identifier)}`}
                title={`${parentIssue.identifier} — ${parentIssue.title}`}
                className="focus-visible:outline-info flex min-w-0 gap-1 rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                <span className="shrink-0 font-mono text-[11.5px]">
                  {parentIssue.identifier}
                </span>
                <span className="text-fg-muted truncate">
                  — {parentIssue.title}
                </span>
              </Link>
            ) : (
              <span className="text-fg-muted">—</span>
            )}
          </dd>
          <dt className="text-fg-muted">{milestoneNoun}</dt>
          <dd className={issue.milestone ? 'text-fg' : 'text-fg-muted'}>
            {issue.milestone?.name ?? `No ${milestoneNoun.toLowerCase()}`}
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
              className="bg-surface-2 h-1.5 overflow-hidden rounded-full"
            >
              <div
                className="bg-good h-full rounded-full"
                style={{ width: `${(completed / subIssues.length) * 100}%` }}
              />
            </div>
            <p className="text-fg-muted text-xs">{summary}</p>
            <div className="space-y-0.5">
              {visibleSubIssues.map((subIssue) => (
                <ProjectsIssueRefRow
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
              <button
                type="button"
                onClick={() => setShowAll((value) => !value)}
                className="focus-visible:outline-info text-fg-muted hover:text-fg inline-flex h-8 cursor-pointer items-center rounded-md px-1 text-xs focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                {showAll ? 'Show fewer' : `Show ${subIssues.length - 5} more`}
              </button>
            ) : null}
          </>
        ) : isContainer ? (
          <p className="text-fg-muted text-xs">
            Child work is grouped by {milestoneLower} in the Overview.
          </p>
        ) : (
          <p className="text-fg-muted text-xs">No sub-items.</p>
        )}
        {canEdit ? (
          <Link
            href={`/issues/new?parent=${encodeURIComponent(issue.identifier)}`}
            className="focus-visible:outline-info text-fg-muted hover:text-fg inline-flex h-8 items-center rounded-md px-1 text-xs focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            ＋ Add sub-item
          </Link>
        ) : null}
      </div>
    </ProjectsRailSection>
  )
}
