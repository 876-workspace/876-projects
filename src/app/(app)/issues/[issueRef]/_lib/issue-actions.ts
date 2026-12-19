import { createElement } from 'react'

import { Pencil } from '@/components/ui/icons'
import type { PageAction } from '@/design-system/adaptive/actions/types'

/** Built once at module scope: action icons travel through the phone registry. */
const EDIT_ICON = createElement(Pencil, { 'aria-hidden': true })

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
