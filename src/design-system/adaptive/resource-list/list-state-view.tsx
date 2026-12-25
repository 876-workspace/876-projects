'use client'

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
  switch (kind) {
    case 'empty':
      return (
        <EmptyState
          title={copy.empty.title}
          description={copy.empty.description}
          action={copy.empty.action}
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
