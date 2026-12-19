import { createElement } from 'react'

import { Duplicate, Pencil } from '@/components/ui/icons'
import type { PageAction } from '@/design-system/adaptive/actions/types'

/** Built once at module scope: action icons travel through the phone registry. */
const EDIT_ICON = createElement(Pencil, { 'aria-hidden': true })
const CLONE_ICON = createElement(Duplicate, { 'aria-hidden': true })

/**
 * The goal record's header actions (D05): Edit as the primary and Clone in
 * the overflow, each only when the server passed its link after the
 * permission checks.
 */
export function goalRecordActions(links: {
  editHref?: string
  cloneHref?: string
}): PageAction[] {
  const actions: PageAction[] = []
  if (links.editHref)
    actions.push({
      id: 'goal.edit',
      kind: 'link',
      href: links.editHref,
      label: 'Edit',
      icon: EDIT_ICON,
      placement: 'primary',
    })
  if (links.cloneHref)
    actions.push({
      id: 'goal.clone',
      kind: 'link',
      href: links.cloneHref,
      label: 'Clone',
      icon: CLONE_ICON,
      placement: 'overflow',
    })
  return actions
}
