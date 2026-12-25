'use client'

import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import { useIsCompact } from '@/design-system/adaptive/environment/use-size-class'
import { PageHeaderActions } from '@/design-system/adaptive/page-header/page-header-actions'

/**
 * Add label, and on a phone Add group too: the capsule is the one place to
 * create there, so the row's Add group button is left to wider screens.
 */
export function LabelHeaderActions({ canEdit }: { canEdit: boolean }) {
  const compact = useIsCompact()
  if (!canEdit) return <PageHeaderActions actions={[]} />
  const add = newAction('settings.labels', '/settings/labels/new', 'Add label')
  return (
    <PageHeaderActions
      actions={
        compact
          ? [
              add,
              {
                ...newAction(
                  'settings.label-groups',
                  '/settings/labels/new?group=1',
                  'Add group'
                ),
                placement: 'overflow',
              },
            ]
          : [add]
      }
    />
  )
}
