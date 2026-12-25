'use client'

import { countGroupConditions } from '@876/projects/views'

import type { ResourceViewController } from '@/components/ui/views/use-resource-view'
import { Button } from '@/design-system/primitives/button'

/** Opens the filter builder; shows how many conditions the view has. */
export function ViewFilterPill({
  view,
}: {
  view: Pick<ResourceViewController, 'activeFilter' | 'openFilterPanel'>
}) {
  const count = view.activeFilter ? countGroupConditions(view.activeFilter) : 0
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      aria-label={count ? `Filter, ${count} active` : 'Filter'}
      onClick={() => view.openFilterPanel('edit')}
    >
      Filter
      {count ? (
        <span aria-hidden="true" className="text-fg-muted">
          · {count}
        </span>
      ) : null}
    </Button>
  )
}
