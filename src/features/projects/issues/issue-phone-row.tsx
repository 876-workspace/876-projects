import type { Issue } from '@876/projects/contracts'
import { formatIssuePriority } from '@876/projects/issue-state'

import { WorkItemIcon } from '@/components/patterns/work-item-icon'
import { MoreHorizontalIcon } from '@/components/ui/icons'
import type { PhoneRowDefinition } from '@/components/ui/phone-list'
import { claimsSummary } from '@/features/fleet/issue-claim-label'
import { formatDate } from '@/features/projects/format-date'
import { formatIssueStatus } from '@/features/projects/status-badges'
import { personLabel } from '@/lib/people/display'

/** An Issue's two-line row on a phone. */
export function issuePhoneRow({
  userLabels,
  hrefFor,
  onMore,
}: {
  userLabels: Readonly<Record<string, string>>
  hrefFor: (identifier: string) => string
  /** Opens the Issue's own menu. */
  onMore?: (issue: Issue) => void
}): PhoneRowDefinition<Issue> {
  return {
    key: (issue) => issue.id,
    href: (issue) => hrefFor(issue.identifier),
    label: (issue) => `${issue.identifier} ${issue.title}`,
    leading: (issue) => (
      <WorkItemIcon
        typeKey={issue.typeKey}
        typeName={issue.type?.name}
        workKind={issue.workKind}
        className="mr-0"
      />
    ),
    primary: (issue) => issue.title,
    secondary: (issue) => {
      const claim = claimsSummary(issue.claims, Math.floor(Date.now() / 1000))
      return [
        issue.identifier,
        issue.state?.name ?? formatIssueStatus(issue.status),
        issue.priority === 'urgent' || issue.priority === 'high'
          ? formatIssuePriority(issue.priority)
          : null,
        claim
          ? `Claimed by ${claim}`
          : issue.assigneeUserId
            ? personLabel(userLabels, issue.assigneeUserId, '')
            : null,
      ]
    },
    meta: (issue) =>
      issue.dueDate === null ? null : `Due ${formatDate(issue.dueDate)}`,
    actions: onMore
      ? (issue) => [
          {
            label: 'More actions',
            icon: MoreHorizontalIcon,
            onSelect: () => onMore(issue),
          },
        ]
      : undefined,
  }
}
