import { createElement } from 'react'

import { Pencil } from '@/components/ui/icons'
import type { PageAction } from '@/design-system/adaptive/actions/types'

/** Built once at module scope: action icons travel through the phone registry. */
const EDIT_ICON = createElement(Pencil, { 'aria-hidden': true })

/**
 * The Initiative record's header actions (D05): Edit as the primary, for
 * viewers who may edit. Archive, Restore and Delete keep their confirmations
 * in `InitiativeLifecycleActions`.
 */
export function initiativeRecordActions(initiative: {
  id: string
  canEdit: boolean
}): PageAction[] {
  if (!initiative.canEdit) return []
  return [
    {
      id: 'initiative.edit',
      kind: 'link',
      href: `/initiatives/${encodeURIComponent(initiative.id)}/edit`,
      label: 'Edit',
      icon: EDIT_ICON,
      placement: 'primary',
    },
  ]
}
