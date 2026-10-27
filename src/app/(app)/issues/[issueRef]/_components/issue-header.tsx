import Link from 'next/link'
import type { Issue } from '@876/projects/contracts'
import { formatIssuePriority } from '@876/projects/issue-state'
import { ArrowLeft, Pencil } from '@/components/ui/icons'
import type { ReactNode } from 'react'

import { IssueTitleEditor } from '@/features/projects/components/issue-title-editor'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { StatusDot } from '@/design-system/data/status-dot'

export type IssueHeaderProps = {
  issue: Issue
  editHref?: string
  actions?: ReactNode
  mobileActions?: ReactNode
  mobileOverflow?: ReactNode
  detailsTrigger?: ReactNode
  parentIssue?: Issue | null
  issuesHref?: string
  canEdit?: boolean
  revision?: number
}

/**
 * Projects-native issue header: breadcrumb, medium title, quiet meta row,
 * and compact contextual actions. Replaces the shared IssueDetailHeader.
 */
export function IssueHeader({
  issue,
  editHref,
  actions,
  mobileActions,
  mobileOverflow,
  detailsTrigger,
  parentIssue,
  issuesHref = '/issues',
  canEdit = false,
  revision = issue.revision,
}: IssueHeaderProps) {
  return (
    <header>
      <div className="flex h-8 items-center justify-between sm:hidden">
        <Link
          href={issuesHref}
          className="text-fg-muted hover:text-fg text-small inline-flex items-center gap-1"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Issues
        </Link>
        {mobileOverflow}
      </div>
      <p className="projects-eyebrow">
        <Link href={issuesHref} className="hover:text-fg">
          Issues
        </Link>
        {' / '}
        <span className="font-mono">{issue.identifier}</span>
      </p>
      <div className="mt-1 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-[1_1_28rem]">
          {canEdit ? (
            <IssueTitleEditor issue={issue} revision={revision} />
          ) : (
            <h1
              title={issue.title}
              className="text-fg line-clamp-3 text-xl leading-7 font-medium tracking-[-0.02em]"
            >
              {issue.title}
            </h1>
          )}
          <div className="mt-2 flex min-h-6 flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="text-fg-muted text-caption font-mono">
              {issue.identifier}
            </span>
            {issue.priority !== 'none' ? (
              <StatusDot
                tone={
                  issue.priority === 'urgent'
                    ? 'negative'
                    : issue.priority === 'high'
                      ? 'warning'
                      : 'neutral'
                }
              >
                {formatIssuePriority(issue.priority)}
              </StatusDot>
            ) : null}
            <span className="text-fg-muted text-xs">
              {issue.type?.name ?? issue.typeKey}
            </span>
            {parentIssue ? (
              <Link
                href={`${issuesHref}/${encodeURIComponent(parentIssue.identifier)}`}
                className="text-fg-muted hidden max-w-[28ch] truncate text-xs hover:underline sm:inline"
              >
                Parent{' '}
                <span className="font-mono">{parentIssue.identifier}</span>
              </Link>
            ) : null}
            <span className="ml-auto min-[901px]:hidden">{detailsTrigger}</span>
          </div>
        </div>
        {(actions ?? editHref) ? (
          <div className="hidden shrink-0 items-center gap-1.5 sm:flex">
            {actions}
            {editHref ? (
              <ProjectsButton variant="secondary" href={editHref}>
                <Pencil aria-hidden="true" />
                Edit
              </ProjectsButton>
            ) : null}
          </div>
        ) : null}
        {mobileActions ? (
          <div className="flex w-full min-w-0 items-center gap-1.5 sm:hidden">
            {mobileActions}
            {editHref ? (
              <ProjectsButton
                variant="secondary"
                size="icon"
                href={editHref}
                aria-label="Edit issue"
                title="Edit issue"
              >
                <Pencil aria-hidden="true" />
              </ProjectsButton>
            ) : null}
          </div>
        ) : null}
      </div>
    </header>
  )
}
