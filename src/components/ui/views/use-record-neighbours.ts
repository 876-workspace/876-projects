'use client'

import {
  buildCollectionQuery,
  decodeViewState,
  type CollectionNeighbours,
  type CollectionQuery,
} from '@876/projects/views'
import {
  expandRecordCollectionParams,
  useRecordCollectionParams,
  withRecordCollectionParams,
} from '../lib/collection-state'

export type LoadRecordNeighbours = (
  id: string,
  query: CollectionQuery,
  signal?: AbortSignal
) => Promise<(CollectionNeighbours & { nextKey?: string | null }) | null>

/** Snapshot the next record before deletion removes the anchor. */
export function useRecordDeletionHref(
  basePath: string,
  load: LoadRecordNeighbours
) {
  const params = useRecordCollectionParams(basePath)
  return async (id: string) => {
    const fallback = withRecordCollectionParams(basePath, params, basePath)
    let storage: Storage | undefined
    try {
      storage = window.sessionStorage
    } catch {
      /* Optional. */
    }
    const expanded = expandRecordCollectionParams(params, basePath, storage)
    const decoded = decodeViewState(expanded.params).state
    if (!decoded?.view) return fallback
    const query = buildCollectionQuery(
      {
        apiView: decoded.view,
        apiFilter: decoded.filter,
        apiSort: decoded.sort,
        activeGroupBy: decoded.group,
      },
      expanded.params.get('q') ?? undefined
    )
    try {
      const adjacent = await load(id, query, AbortSignal.timeout(2500))
      const key =
        adjacent?.nextKey === undefined ? adjacent?.nextId : adjacent.nextKey
      return adjacent?.stillInView && key
        ? withRecordCollectionParams(
            `${basePath}/${encodeURIComponent(key)}`,
            params,
            basePath
          )
        : fallback
    } catch {
      return fallback
    }
  }
}
