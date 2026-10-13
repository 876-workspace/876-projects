import Link from 'next/link'
import type { Issue } from '@876/projects/contracts'
import { Markdown } from '@876/ui/markdown'
import type { ReactNode } from 'react'
import { termLabel } from '@876/projects/vocabulary'

import { ProjectsCard } from '@/design-system/primitives/projects-card'
import {
  ProjectsSection,
  ProjectsSectionHeader,
} from '@/design-system/primitives/projects-section-header'

/**
 * Projects-native issue overview: container progress, description, and the
 * acceptance-criteria slot. Each grouping renders in its own card.
 */
export function IssueOverview({
  issue,
  subIssues = [],
  editHref,
  acceptanceCriteria,
}: {
  issue: Issue
  subIssues?: readonly Issue[]
  editHref?: string
  acceptanceCriteria?: ReactNode
}) {
  const milestoneWord = termLabel('milestone').toLowerCase()
  const isContainer = (issue.type?.hierarchyLevel ?? 0) > 1
  const completed = subIssues.filter(
    (subIssue) => subIssue.state?.category === 'completed'
  ).length
  const active = subIssues.filter(
    (subIssue) => subIssue.state?.category === 'in-progress'
  ).length
  const blocked = subIssues.filter((subIssue) => subIssue.blocked).length
  const milestoneGroups = Array.from(
    subIssues.reduce((groups, subIssue) => {
      const milestone = subIssue.milestone?.name ?? `No ${milestoneWord}`
      const group = groups.get(milestone) ?? []
      group.push(subIssue)
      groups.set(milestone, group)
      return groups
    }, new Map<string, Issue[]>())
  )

  return (
    <div className="space-y-5">
      {isContainer ? (
        <ProjectsSection
          aria-label="Container work summary"
          className="min-w-0"
        >
          <ProjectsSectionHeader
            title="Progress"
            detail={
              subIssues.length
                ? `${completed} / ${subIssues.length} complete · ${Math.round((completed / subIssues.length) * 100)}%`
                : 'No child work yet'
            }
          />
          <ProjectsCard>
            {subIssues.length ? (
              <div
                role="progressbar"
                aria-label="Child work completed"
                aria-valuemin={0}
                aria-valuemax={subIssues.length}
                aria-valuenow={completed}
                className="bg-surface-2 mt-2 h-1.5 overflow-hidden rounded-full"
              >
                <div
                  className="bg-good h-full rounded-full"
                  style={{ width: `${(completed / subIssues.length) * 100}%` }}
                />
              </div>
            ) : null}
            <ul className="text-fg-muted mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px]">
              <li className="text-good">{completed} done</li>
              <li className="text-info">{active} active</li>
              {blocked ? (
                <li className="text-warn">{blocked} blocked</li>
              ) : null}
            </ul>
            {milestoneGroups.length ? (
              <div className="mt-4 space-y-1">
                <h3 className="text-fg-muted text-[11px] font-medium">
                  Child work by {milestoneWord}
                </h3>
                {milestoneGroups.map(([milestone, items]) => (
                  <details
                    key={milestone}
                    className="group border-line min-w-0 border-t py-2"
                  >
                    <summary className="flex min-h-9 cursor-pointer items-center justify-between gap-3 text-[12.5px] [&::-webkit-details-marker]:hidden">
                      <span className="text-fg min-w-0 font-medium break-words">
                        {milestone}
                      </span>
                      <span className="text-fg-muted shrink-0 text-[11.5px] tabular-nums">
                        {
                          items.filter(
                            (item) => item.state?.category === 'completed'
                          ).length
                        }{' '}
                        / {items.length}
                      </span>
                    </summary>
                    <ul className="divide-line divide-y">
                      {items.map((item) => (
                        <li key={item.id} className="min-w-0 py-2">
                          <Link
                            href={`/issues/${encodeURIComponent(item.identifier)}`}
                            title={`${item.identifier} — ${item.title}`}
                            className="focus-visible:outline-info flex min-h-9 min-w-0 items-center gap-2 rounded-sm text-[12.5px] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                          >
                            <span
                              aria-hidden="true"
                              className="size-1.5 shrink-0 rounded-full"
                              style={{
                                backgroundColor:
                                  item.state?.color ??
                                  'var(--projects-fg-subtle)',
                              }}
                            />
                            <span className="shrink-0 font-mono text-[11.5px]">
                              {item.identifier}
                            </span>
                            <span className="line-clamp-2 min-w-0 flex-1 break-words">
                              {item.title}
                            </span>
                            <span className="text-fg-muted shrink-0 text-[11.5px]">
                              {item.state?.name ?? item.status}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </details>
                ))}
              </div>
            ) : null}
          </ProjectsCard>
        </ProjectsSection>
      ) : null}
      {issue.summary ? (
        <p className="text-fg max-w-[78ch] text-[13px] leading-6">
          {issue.summary}
        </p>
      ) : null}
      <section aria-label="Description" className="min-w-0">
        <ProjectsCard>
          <details open className="group min-w-0">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
              <span className="text-fg text-[15px] leading-6 font-medium tracking-[-0.01em]">
                Description
              </span>
              <span className="text-fg-muted text-xs group-open:hidden">
                Expand
              </span>
              <span className="text-fg-muted hidden text-xs group-open:inline">
                Collapse
              </span>
            </summary>
            <div className="mt-3 max-w-[78ch] text-[13px] leading-6 break-words">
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
        </ProjectsCard>
      </section>
      {acceptanceCriteria}
    </div>
  )
}
