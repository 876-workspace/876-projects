import Link from 'next/link'
import type { Issue } from '@876/projects/contracts'
import { formatIssuePriority } from '@876/projects/issue-state'
import { ArrowLeft, ClipboardList, Pencil } from '@/components/ui/icons'
import type { ReactNode } from 'react'

import { DetailHero } from '@/components/patterns/detail/detail-hero'
import { IssueTitleEditor } from '@/features/projects/components/issue-title-editor'
import { IconTile } from '@/design-system/primitives/icon-tile'
import { Badge } from '@/design-system/primitives/badge'
import { PageTitle } from '@/design-system/layout/page'
import { issueStatusTone } from '@/features/projects/status-tones'
import { claimsSummary } from '@/features/fleet/issue-claim-label'
import { buttonVariants } from '@/design-system/primitives/button'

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
 * Projects-native issue header: Console DetailHero card on phone and
 * clean desktop record header with breadcrumb, title editor, and actions.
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
    <div className="flex flex-col gap-3">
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
      <DetailHero
        responsive
        iconDesktop="hide"
        icon={
          <IconTile tone="blue" variant="solid" size="xl">
            <ClipboardList aria-hidden="true" />
          </IconTile>
        }
        eyebrow={
          <span className="max-sm:hidden">
            <Link href={issuesHref} className="hover:text-fg">
              Issues
            </Link>
            {' / '}
            <span className="font-mono">{issue.identifier}</span>
          </span>
        }
        titleSlot={
          canEdit ? (
            <IssueTitleEditor issue={issue} revision={revision} />
          ) : (
            <PageTitle title={issue.title} className="line-clamp-3">
              {issue.title}
            </PageTitle>
          )
        }
        status={
          issue.state?.name ? (
            <Badge
              tone={issueStatusTone(issue.state.category ?? issue.status)}
            >
              {issue.state.name}
            </Badge>
          ) : undefined
        }
        facts={[
          <span key="id" className="font-mono">
            {issue.identifier}
          </span>,
          issue.priority !== 'none' ? (
            <Badge
              key="priority"
              variant="dot"
              tone={
                issue.priority === 'urgent'
                  ? 'negative'
                  : issue.priority === 'high'
                    ? 'warning'
                    : 'neutral'
              }
            >
              {formatIssuePriority(issue.priority)}
            </Badge>
          ) : null,
          issue.type?.name ?? issue.typeKey,
          claimsSummary(issue.claims, Math.floor(Date.now() / 1000)) ? (
            <Badge key="claim" variant="dot" tone="info">
              Claimed by{' '}
              {claimsSummary(issue.claims, Math.floor(Date.now() / 1000))}
            </Badge>
          ) : null,
          parentIssue ? (
            <Link
              key="parent"
              href={`${issuesHref}/${encodeURIComponent(parentIssue.identifier)}`}
              className="text-fg-muted hidden max-w-[28ch] truncate hover:underline sm:inline"
            >
              Parent <span className="font-mono">{parentIssue.identifier}</span>
            </Link>
          ) : null,
        ]}
        actions={
          (actions ?? editHref) ? (
            <div className="hidden shrink-0 items-center gap-1.5 sm:flex">
              {actions}
              {editHref ? (
                <Link
                  href={editHref}
                  className={buttonVariants({ variant: 'secondary' })}
                >
                  <Pencil aria-hidden="true" />
                  Edit
                </Link>
              ) : null}
            </div>
          ) : undefined
        }
      />
      {detailsTrigger || mobileActions ? (
        <div className="flex flex-wrap items-center gap-1.5 min-[901px]:hidden">
          {mobileActions ? (
            <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:hidden">
              {mobileActions}
              {editHref ? (
                <Link
                  href={editHref}
                  aria-label="Edit issue"
                  title="Edit issue"
                  className={buttonVariants({
                    variant: 'secondary',
                    size: 'icon',
                  })}
                >
                  <Pencil aria-hidden="true" />
                </Link>
              ) : null}
            </div>
          ) : null}
          {detailsTrigger ? (
            <span className="ml-auto">{detailsTrigger}</span>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
