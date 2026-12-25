import * as React from 'react'
import { useSearchParams } from 'next/navigation'

import {
  collectionHref,
  RECORD_CONTEXT_MAX_URL_LENGTH,
  RECORD_COLLECTION_VIEW,
  recordCollectionParams,
  compactRecordCollectionParams,
  withRecordCollectionParams,
} from './collection-params'

export * from './collection-params'

export function useCollectionHref(
  basePath: string
): (recordId?: string) => string {
  const params = useSearchParams()
  const query = params?.toString() ?? ''
  return React.useCallback(
    (recordId?: string) =>
      collectionHref(basePath, new URLSearchParams(query), recordId),
    [basePath, query]
  )
}

// Detail navigation stays in the same collection, not the same loaded page.
export function useRecordCollectionParams(
  scope: string,
  view?: string,
  group?: string | null
) {
  const search = useSearchParams()
  const context = view
    ? // A list names its view. On another record's page it still reads its own
      // parameters, never those of the list that record was opened from.
      recordCollectionParams(
        {
          get: (name) =>
            name === RECORD_COLLECTION_VIEW
              ? null
              : (search?.get(name) ?? null),
        },
        view
      )
    : search?.get(RECORD_COLLECTION_VIEW)
      ? recordCollectionParams(search)
      : new URLSearchParams()
  if (group) context.set('group', group)
  const key = context.toString()
  const [compact, setCompact] = React.useState<{
    key: string
    scope: string
    query: string
  }>()
  React.useEffect(() => {
    if (!scope || key.length <= RECORD_CONTEXT_MAX_URL_LENGTH) return
    try {
      const params = compactRecordCollectionParams(
        new URLSearchParams(key),
        scope,
        window.sessionStorage,
        () => window.crypto.randomUUID()
      )
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCompact({ key, scope, query: params.toString() })
    } catch {
      // Storage is optional.
    }
  }, [key, scope])
  const query =
    compact?.key === key && compact.scope === scope ? compact.query : key
  return React.useMemo(() => new URLSearchParams(query), [query])
}

export function useRecordCollectionHref(
  scope: string,
  view?: string,
  group?: string | null
) {
  const params = useRecordCollectionParams(scope, view, group)
  return React.useCallback(
    (href: string) => withRecordCollectionParams(href, params, scope),
    [params, scope]
  )
}
