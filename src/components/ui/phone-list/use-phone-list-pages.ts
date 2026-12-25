'use client'

import * as React from 'react'

import type { PhoneListPageResult } from './types'

type PageError = { message: string; code?: string }

type PagesState<Row> = {
  key: string
  rows: Row[]
  hasMore: boolean
  pending: boolean
  error: PageError | null
  loadingMore: boolean
  loadMoreError: PageError | null
  /** When the shown rows were last loaded; null for server-seeded rows. */
  fetchedAt: number | null
}

type PageLoader<T> = (
  cursor: string | undefined,
  ctx?: { signal: AbortSignal }
) => Promise<PhoneListPageResult<T>>

function firstPageState<Row>(key: string): PagesState<Row> {
  return {
    key,
    rows: [],
    hasMore: false,
    pending: true,
    error: null,
    loadingMore: false,
    loadMoreError: null,
    fetchedAt: null,
  }
}

function seededState<Row>(
  key: string,
  initial: { rows: Row[]; hasMore: boolean } | undefined
): PagesState<Row> {
  if (!initial) return firstPageState(key)
  return {
    ...firstPageState<Row>(key),
    pending: false,
    rows: initial.rows,
    hasMore: initial.hasMore,
  }
}

function appendUnique<Row extends { id: string }>(rows: Row[], next: Row[]) {
  const seen = new Set(rows.map((row) => row.id))
  const added = next.filter((row) => {
    if (seen.has(row.id)) return false
    seen.add(row.id)
    return true
  })
  return added.length ? [...rows, ...added] : rows
}

/** Calls the loader; resolves to null when the request was aborted. */
async function loadUnlessAborted<T>(
  load: PageLoader<T>,
  cursor: string | undefined,
  controller: AbortController
): Promise<PhoneListPageResult<T> | null> {
  try {
    const result = await load(cursor, { signal: controller.signal })
    return controller.signal.aborted ? null : result
  } catch (error) {
    if (controller.signal.aborted) return null
    throw error
  }
}

/**
 * Scroll loading for phone lists (D07). Loads the first page with the
 * resource's existing loader, then appends the next page from the last row's
 * id, which is the list cursor the URL pager uses. The cursor lives here, not
 * in the URL, and everything resets when `resetKey` (view, filter, search,
 * sort) changes. One load runs at a time, and rows already shown are never
 * added twice.
 *
 * The loader gets an `AbortSignal`: a request still running when `resetKey`
 * changes or the list unmounts is aborted and its result ignored. `initial`
 * starts the list from rows already in hand (a list restored on back) and
 * skips the first fetch for the `resetKey` it was given with.
 */
export function usePhoneListPages<T, Row extends { id: string }>({
  load,
  toRow,
  resetKey,
  initial,
}: {
  /** Loads one page; `cursor` is the id of the last row already shown. */
  load: PageLoader<T>
  toRow: (item: T) => Row
  resetKey: string
  /** Rows to start from; the first fetch is skipped when given. */
  initial?: { rows: Row[]; hasMore: boolean }
}) {
  const [stored, setState] = React.useState<PagesState<Row>>(() =>
    seededState(resetKey, initial)
  )
  // The key that `initial` was given for: its first page is already shown.
  const seededKey = React.useRef<string | null>(initial ? resetKey : null)
  const [attempt, setAttempt] = React.useState(0)
  let state = stored
  if (stored.key !== resetKey) {
    state = firstPageState(resetKey)
    setState(state)
  }

  const latest = React.useRef({ load, toRow, state })
  React.useLayoutEffect(() => {
    latest.current = { load, toRow, state }
  })
  // The key whose next page is loading, so a scroll and a tap cannot both ask.
  const loadingKey = React.useRef<string | null>(null)
  // Requests still running for the current key; aborted on reset and unmount.
  const inFlight = React.useRef(new Set<AbortController>())

  React.useEffect(() => {
    const running = inFlight.current
    return () => {
      for (const controller of running) controller.abort()
      running.clear()
      loadingKey.current = null
    }
  }, [resetKey])

  React.useEffect(() => {
    if (seededKey.current === resetKey && attempt === 0) return
    seededKey.current = null
    const controller = new AbortController()
    const running = inFlight.current
    running.add(controller)
    const { load: loadPage, toRow: mapRow, state: current } = latest.current
    // Read again as far as the rows already shown, so the list keeps its place.
    const target = current.key === resetKey ? current.rows.length : 0
    async function readRows() {
      const shown: T[] = []
      for (;;) {
        const last = shown.at(-1)
        const page = await loadUnlessAborted(
          loadPage,
          last ? mapRow(last).id : undefined,
          controller
        )
        if (!page || page.error) return page
        shown.push(...page.data.data)
        if (!page.data.has_more || shown.length >= target || !page.data.data[0])
          return { ...page, data: { ...page.data, data: shown } }
      }
    }
    void readRows().then((result) => {
      running.delete(controller)
      if (!result) return
      setState((previous) => {
        if (previous.key !== resetKey) return previous
        if (result.error)
          return { ...previous, pending: false, error: result.error }
        return {
          ...previous,
          pending: false,
          error: null,
          rows: appendUnique([], result.data.data.map(mapRow)),
          hasMore: result.data.has_more,
          fetchedAt: Date.now(),
        }
      })
    })
    return () => {
      controller.abort()
      running.delete(controller)
    }
  }, [resetKey, attempt])

  const loadMore = React.useCallback(() => {
    const { load: loadPage, toRow: mapRow, state: current } = latest.current
    if (current.pending || current.error || !current.hasMore) return
    if (loadingKey.current === current.key) return
    const key = current.key
    const cursor = current.rows.at(-1)?.id
    loadingKey.current = key
    const controller = new AbortController()
    const running = inFlight.current
    running.add(controller)
    setState((previous) =>
      previous.key === key
        ? { ...previous, loadingMore: true, loadMoreError: null }
        : previous
    )
    void loadUnlessAborted(loadPage, cursor, controller).then((result) => {
      running.delete(controller)
      if (!result) return
      if (loadingKey.current === key) loadingKey.current = null
      setState((previous) => {
        if (previous.key !== key) return previous
        if (result.error)
          return {
            ...previous,
            loadingMore: false,
            loadMoreError: result.error,
          }
        return {
          ...previous,
          loadingMore: false,
          rows: appendUnique(previous.rows, result.data.data.map(mapRow)),
          hasMore: result.data.has_more,
        }
      })
    })
  }, [])

  const retry = React.useCallback(() => {
    seededKey.current = null
    setState(firstPageState(latest.current.state.key))
    setAttempt((value) => value + 1)
  }, [])

  /**
   * Reads the shown rows again in the background and keeps them until it
   * answers; a failure leaves them in place with `error` set, so the list
   * can say it is showing previous information (D19, D52).
   */
  const refresh = React.useCallback(() => {
    seededKey.current = null
    setState((previous) => ({ ...previous, error: null }))
    setAttempt((value) => value + 1)
  }, [])

  return {
    rows: state.rows,
    fetchedAt: state.fetchedAt,
    refresh,
    pending: state.pending,
    error: state.error,
    hasMore: state.hasMore,
    loadingMore: state.loadingMore,
    loadMoreError: state.loadMoreError,
    loadMore,
    retry,
  }
}
