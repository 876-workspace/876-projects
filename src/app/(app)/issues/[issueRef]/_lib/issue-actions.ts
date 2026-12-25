import { createElement } from 'react'

import { MessageSquare, Pencil, UserPlus } from '@/components/ui/icons'
import type { PageAction } from '@/design-system/adaptive/actions/types'

/** Built once at module scope: action icons travel through the phone registry. */
const EDIT_ICON = createElement(Pencil, { 'aria-hidden': true })
const COMMENT_ICON = createElement(MessageSquare, { 'aria-hidden': true })
const ASSIGN_ICON = createElement(UserPlus, { 'aria-hidden': true })

/** Opens the Issue's Details sheet, which holds the assignee control. */
export const ISSUE_DETAILS_COMMAND = 'issue.details'

/**
 * The issue record's header actions (D05): Edit as the primary, for viewers
 * who may edit. Status, favourites, reminders and agent actions stay inline
 * controls under the header; the endpoints keep their own checks.
 */
export function issueRecordActions(issue: {
  identifier: string
  canEdit: boolean
}): PageAction[] {
  if (!issue.canEdit) return []
  return [
    {
      id: 'issue.edit',
      kind: 'link',
      href: `/issues/${encodeURIComponent(issue.identifier)}/edit`,
      label: 'Edit',
      icon: EDIT_ICON,
      placement: 'primary',
    },
  ]
}

/** The phone's round buttons under the hero: Comment and Assign. */
export function issueQuickActions(issue: {
  identifier: string
  canComment: boolean
  canEdit: boolean
}): PageAction[] {
  const actions: PageAction[] = []
  if (issue.canComment)
    actions.push({
      id: 'issue.comment',
      kind: 'link',
      href: `/issues/${encodeURIComponent(issue.identifier)}/discussion`,
      label: 'Comment',
      icon: COMMENT_ICON,
      placement: 'secondary',
    })
  if (issue.canEdit)
    actions.push({
      id: 'issue.assign',
      kind: 'command',
      command: ISSUE_DETAILS_COMMAND,
      label: 'Assign',
      icon: ASSIGN_ICON,
      placement: 'secondary',
    })
  return actions
}
