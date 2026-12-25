'use client'

import { useOptionalResourceView } from '@/components/ui/views/resource-view-context'
import type { ResourceViewController } from '@/components/ui/views/use-resource-view'

import {
  AccessState,
  EmptyState,
  ErrorState,
  NoResultsState,
  OfflineState,
} from '../states/list-states'
import { useResourceList } from './resource-list-context'
import type { ListLoadError, ListStateKind } from './types'

/**
 * The default view, when it is the one shown and it leaves records out. An
 * empty list then does not mean there are no records.
 */
function narrowedDefaultView(view: ResourceViewController | null) {
  if (!view) return null
  const { defaultView, systemViewsById } = view.resource
  const shown = systemViewsById[defaultView]
  const all = systemViewsById.all
  return view.activeViewRef === `system:${defaultView}` &&
    shown?.definition.filter?.conditions.length &&
    all
    ? {
        heading: shown.headingLabel,
        all: {
          label: all.label,
          onSelect: () => view.navigateToView('system:all'),
        },
      }
    : null
}

/**
 * The state for `kind`, worded from the list's copy. Used by both bodies, so
 * a list reads the same at every size.
 */
export function ListStateView({
  kind,
  error,
  onRetry,
  onClearFilters,
}: {
  kind: ListStateKind
  error?: ListLoadError | null
  onRetry?: () => void
  onClearFilters?: () => void
}) {
  const { copy } = useResourceList()
  const narrowed = narrowedDefaultView(useOptionalResourceView())
  switch (kind) {
    case 'empty':
      return (
        <EmptyState
          title={
            narrowed
              ? (copy.empty.narrowedTitle ??
                `No ${narrowed.heading.toLowerCase()}`)
              : copy.empty.title
          }
          description={copy.empty.description}
          action={copy.empty.action}
          otherAction={narrowed?.all}
        />
      )
    case 'no-results':
      return (
        <NoResultsState
          title={copy.noResults?.title}
          description={copy.noResults?.description}
          onClear={onClearFilters}
        />
      )
    case 'access':
      return <AccessState section={copy.section} />
    case 'offline':
      return <OfflineState onRetry={onRetry} />
    case 'error': {
      const cause = error?.code ? copy.error?.causes?.[error.code] : undefined
      return (
        <ErrorState
          title={cause?.title ?? copy.error?.title}
          message={cause?.description ?? error?.message}
          onRetry={onRetry}
        />
      )
    }
  }
}
