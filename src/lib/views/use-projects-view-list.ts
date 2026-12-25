'use client'

import { useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { buildCollectionQuery } from '@876/projects/views'

import {
  recordCollectionParams,
  RECORD_COLLECTION_VIEW,
} from '@/components/ui/lib/collection-state'
import {
  resolveDataTableLimit,
  type DataTableLimit,
} from '@/components/ui/lib/data-table-limit'
import { useResourceViewContext } from '@/design-system/views'
import type { ListViewApi } from '@/lib/client/list-views'

export type ViewListState<T> =
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'error'; message: string; code?: string }

type Settled<T> = { key: string; result: ViewListState<T> }

/** The list's own query: on a record page the list travels in its parameters. */
export function useCollectionParams() {
  const params = useSearchParams()
  return params.has(RECORD_COLLECTION_VIEW)
    ? recordCollectionParams(params)
    : params
}

/** A saved view the server rejects no longer matches the list's fields. */
export function isRejectedView(code: string | undefined): boolean {
  return Boolean(code?.startsWith('views/'))
}

/**
 * Loads one page of a list for the page's active view. The server runs the
 * view, filter and sort; this only sends them. The page is read again when the
 * view, search, cursor, limit or Refresh changes.
 */
export function useProjectsViewList<T>(
  api: ListViewApi,
  options: { paged?: boolean } = {}
): {
  state: ViewListState<T>
  retry: () => void
  q: string | undefined
  limit: DataTableLimit
} {
  const view = useResourceViewContext()
  const searchParams = useCollectionParams()
  const q = searchParams.get('q')?.trim() || undefined
  const limit = resolveDataTableLimit(searchParams.get('limit') ?? undefined)
  const startingAfter = searchParams.get('starting_after') ?? undefined
  const endingBefore = searchParams.get('ending_before') ?? undefined
  const [attempt, setAttempt] = useState(0)
  const [settled, setSettled] = useState<Settled<T> | null>(null)
  const { markLoaded, setNeedsRepair, needsRepair, restoringCollectionDraft } =
    view

  const params = {
    ...buildCollectionQuery(view, q),
    ...(options.paged === false ? {} : { limit }),
    ...(startingAfter ? { startingAfter } : {}),
    ...(endingBefore ? { endingBefore } : {}),
  }
  const key = JSON.stringify([params, view.refreshVersion, attempt])
  const savedView = view.apiView.startsWith('saved:')

  useEffect(() => {
    if (needsRepair || restoringCollectionDraft) return
    const controller = new AbortController()
    const { signal } = controller
    void api.list<T>(JSON.parse(key)[0], { signal }).then((result) => {
      if (signal.aborted) return
      if (result.error) {
        if (savedView && isRejectedView(result.error.code)) {
          setNeedsRepair(true)
          return
        }
        setSettled({
          key,
          result: {
            status: 'error',
            message: result.error.message,
            code: result.error.code,
          },
        })
        return
      }
      setSettled({ key, result: { status: 'ready', data: result.data } })
      markLoaded()
    })
    return () => controller.abort()
  }, [
    api,
    key,
    needsRepair,
    restoringCollectionDraft,
    savedView,
    markLoaded,
    setNeedsRepair,
  ])

  const retry = () => setAttempt((value) => value + 1)
  const state: ViewListState<T> =
    !restoringCollectionDraft && settled?.key === key
      ? settled.result
      : { status: 'loading' }
  return { state, retry, q, limit }
}
