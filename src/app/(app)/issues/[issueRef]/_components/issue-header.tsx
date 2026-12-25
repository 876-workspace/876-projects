import { issueHref } from '@/features/projects/issues/issue-collection'
import Link from 'next/link'
import type { Issue } from '@876/projects/contracts'
import { formatIssuePriority } from '@876/projects/issue-state'
import { ClipboardList } from '@/components/ui/icons'
import type { ReactNode } from 'react'

import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import { IssueTitleEditor } from '@/features/projects/components/issue-title-editor'
import { IconTile } from '@/design-system/primitives/icon-tile'
import { Badge } from '@/design-system/primitives/badge'
import { issueStatusTone } from '@/features/projects/status-tones'
import { claimsSummary } from '@/features/fleet/issue-claim-label'

import { issueQuickActions, issueRecordActions } from '../_lib/issue-actions'

/** Who holds the issue's live claims now (a server render reads the clock once). */
function currentClaims(claims: Issue['claims']) {
  return claimsSummary(claims, Math.floor(Date.now() / 1000))
}

export type IssueHeaderProps = {
  issue: Issue
  /** Inline controls under the header: status, favourite, reminders, agents. */
  controls?: ReactNode
  parentIssue?: Issue | null
  canEdit?: boolean
  canComment?: boolean
  revision?: number
}

/**
 * The issue record's header (`RecordDetail.Header`): identity, status, one
 * meta row and Edit as a descriptor, which phones show in the `record` top
 * bar. The issue's inline controls follow in one row at every size.
 */
export function IssueHeader({
  issue,
  controls,
  parentIssue,
  canEdit = false,
  canComment = false,
  revision = issue.revision,
}: IssueHeaderProps) {
  const claimedBy = currentClaims(issue.claims)
  return (
    <>
      <RecordDetail.Header
        media={
          <IconTile tone="blue" variant="solid" size="xl">
            <ClipboardList aria-hidden="true" />
          </IconTile>
        }
        title={
          canEdit ? (
            <IssueTitleEditor issue={issue} revision={revision} />
          ) : (
            <span className="line-clamp-3">{issue.title}</span>
          )
        }
        name={issue.title}
        subtitle={issue.identifier}
        status={
          issue.state?.name
            ? {
                label: issue.state.name,
                tone: issueStatusTone(issue.state.category ?? issue.status),
              }
            : null
        }
        meta={[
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
          claimedBy ? (
            <Badge key="claim" variant="dot" tone="info">
              Claimed by {claimedBy}
            </Badge>
          ) : null,
          parentIssue ? (
            <Link
              key="parent"
              href={issueHref(parentIssue.identifier)}
              className="text-fg-muted max-w-[28ch] truncate hover:underline"
            >
              Parent <span className="font-mono">{parentIssue.identifier}</span>
            </Link>
          ) : null,
        ]}
        actions={issueRecordActions({ identifier: issue.identifier, canEdit })}
      />
      <RecordDetail.QuickActions
        actions={issueQuickActions({
          identifier: issue.identifier,
          canComment,
          canEdit,
        })}
      />
      {controls ? (
        <div
          data-slot="issue-controls"
          className="flex flex-wrap items-center gap-1.5"
        >
          {controls}
        </div>
      ) : null}
    </>
  )
}
