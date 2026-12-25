'use client'

import {
  createElement,
  Suspense,
  use,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useSearchParams } from 'next/navigation'
import { buildCollectionQuery } from '@876/projects/views'

import {
  resolveDataTableLimit,
  type DataTableLimit,
} from '@/components/ui/lib/data-table-limit'
import { useResourceViewContext } from '@/design-system/views'
import type { ListViewApi, ViewListParams } from '@/lib/client/list-views'
import type { ClientResult } from '@/types/client'

import { viewListKey, type ServedRows } from './view-list-request'

export type ViewListState<T> =
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'error'; message: string; code?: string }

/** A saved view the server rejects no longer matches the list's fields. */
export function isRejectedView(code: string | undefined): boolean {
  return Boolean(code?.startsWith('views/'))
}

type ViewListOptions<T> = {
  /** Loads this many rows and ignores the cursors, for a list with no pager. */
  fixedLimit?: number
  /** The first page the server read for this address. */
  served?: ServedRows<T>
}

/** The page request the active view and the address ask for. */
function useViewListRequest(fixedLimit?: number) {
  const view = useResourceViewContext()
  const search = useSearchParams()
  const q = search.get('q')?.trim() || undefined
  const limit = resolveDataTableLimit(search.get('limit') ?? undefined)
  // Groups are drawn from the rows; they do not change which rows are read.
  const query = buildCollectionQuery({ ...view, activeGroupBy: null }, q)
  const params: ViewListParams = {
    ...query,
    limit: fixedLimit ?? limit,
    ...(fixedLimit === undefined
      ? {
          startingAfter: search.get('starting_after') ?? undefined,
          endingBefore: search.get('ending_before') ?? undefined,
        }
      : {}),
  }
  return { params, key: viewListKey(params), q, limit }
}

/**
 * Shows `fallback` while a new page of the list is read. Put the list's rows
 * inside: they start over when the view, search or page changes.
 */
export function ViewRowsBoundary({
  fixedLimit,
  fallback,
  children,
}: {
  fixedLimit?: number
  fallback: ReactNode
  children: ReactNode
}) {
  const { key } = useViewListRequest(fixedLimit)
  return createElement(Suspense, { key, fallback }, children)
}

/**
 * One page of a list for the page's active view. The server runs the view,
 * filter and sort; this only sends them.
 *
 * Rows the server read with the page are used as they are, and `router.refresh`
 * brings newer ones. The browser asks for itself when the page has none for
 * this request, and to try again. Rows on screen stay while the same page is
 * read again.
 */
export function useProjectsViewList<T>(
  api: ListViewApi,
  { fixedLimit, served }: ViewListOptions<T> = {}
): {
  state: ViewListState<T>
  retry: () => void
  q: string | undefined
  limit: DataTableLimit
} {
  const view = useResourceViewContext()
  const { params, key, q, limit } = useViewListRequest(fixedLimit)
  const [settled, setSettled] = useState<{
    key: string
    result: ClientResult<T>
  } | null>(null)
  const [attempt, setAttempt] = useState<{
    count: number
    /** The page's rows that failed; asking for them again is no use. */
    failed?: ServedRows<T>
  }>({ count: 0 })
  const source =
    served?.key === key && served !== attempt.failed ? served.rows : null
  const {
    markLoaded,
    recount,
    refreshVersion,
    setNeedsRepair,
    needsRepair,
    restoringCollectionDraft,
  } = view
  const savedView = view.apiView.startsWith('saved:')

  const shown = settled?.key === key ? settled.result : null
  // The first paint of a page the server read waits for its rows.
  const result = shown ?? (source ? use(source) : null)

  // The page was rendered again for the same rows, as after an edit.
  const seen = useRef({ key, served, refreshVersion })
  useEffect(() => {
    const before = seen.current
    seen.current = { key, served, refreshVersion }
    if (
      before.key === key &&
      before.served !== served &&
      before.refreshVersion === refreshVersion
    )
      recount()
  }, [key, served, refreshVersion, recount])

  const request = JSON.stringify(params)
  useEffect(() => {
    if (needsRepair || restoringCollectionDraft) return
    const controller = new AbortController()
    const { signal } = controller
    const reading = source ?? api.list<T>(JSON.parse(request), { signal })
    void reading.then((next) => {
      if (signal.aborted) return
      if (next.error && savedView && isRejectedView(next.error.code)) {
        setNeedsRepair(true)
        return
      }
      setSettled({ key, result: next })
      if (!next.error) markLoaded()
    })
    return () => controller.abort()
  }, [
    api,
    key,
    request,
    // A new render of the page and Refresh both mean newer rows may exist.
    served,
    source,
    attempt,
    refreshVersion,
    needsRepair,
    restoringCollectionDraft,
    savedView,
    markLoaded,
    setNeedsRepair,
  ])

  const retry = () => {
    setSettled(null)
    setAttempt(({ count }) => ({ count: count + 1, failed: served }))
  }

  const state: ViewListState<T> =
    restoringCollectionDraft || !result
      ? { status: 'loading' }
      : result.error
        ? {
            status: 'error',
            message: result.error.message,
            code: result.error.code,
          }
        : { status: 'ready', data: result.data }
  return { state, retry, q, limit }
}
