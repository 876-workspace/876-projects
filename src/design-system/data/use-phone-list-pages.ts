'use client'

import * as React from 'react'

type PageError = { message: string; code?: string }

export type PhoneListPageResult<T> =
  | { data: { data: T[]; has_more: boolean; nextCursor?: string }; error: null }
  | { data: null; error: PageError }

function pageResult<T>(load: (cursor: string | undefined) => Promise<PhoneListPageResult<T>>, cursor?: string): Promise<PhoneListPageResult<T>> {
  return Promise.resolve().then(() => load(cursor)).catch(() => ({
    data: null, error: { message: 'Could not load this page. Try again.' },
  }))
}

type PagesState<Row> = {
  key: string
  rows: Row[]
  hasMore: boolean
  nextCursor?: string
  pending: boolean
  error: PageError | null
  loadingMore: boolean
  loadMoreError: PageError | null
}

function firstPageState<Row>(key: string): PagesState<Row> {
  return {
    key,
    rows: [],
    hasMore: false,
    pending: true,
    error: null,
    loadingMore: false,
    loadMoreError: null,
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

/**
 * Scroll loading for phone lists. Loads the first page with the
 * resource's existing loader, then appends the next page from the last row's
 * id, which is the list cursor the URL pager uses. The cursor lives here, not
 * in the URL, and everything resets when `resetKey` (view, filter, search,
 * sort) changes. One load runs at a time, and rows already shown are never
 * added twice.
 */
export function usePhoneListPages<T, Row extends { id: string }>({
  load,
  toRow,
  resetKey,
}: {
  /** Loads one page; `cursor` is the id of the last row already shown. */
  load: (cursor: string | undefined) => Promise<PhoneListPageResult<T>>
  toRow: (item: T) => Row
  resetKey: string
}) {
  const [stored, setState] = React.useState<PagesState<Row>>(() =>
    firstPageState(resetKey)
  )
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
  const inFlight = React.useRef<{ key: string; token: object } | null>(null)
  React.useLayoutEffect(() => {
    inFlight.current = null
    return () => { inFlight.current = null }
  }, [resetKey, attempt])

  React.useEffect(() => {
    let cancelled = false
    const { load: loadPage, toRow: mapRow } = latest.current
    void pageResult(loadPage).then((result) => {
      if (cancelled) return
      setState((previous) => {
        if (previous.key !== resetKey) return previous
        if (result.error)
          return { ...previous, pending: false, error: result.error }
        return {
          ...previous,
          pending: false,
          error: null,
          rows: appendUnique([], result.data.data.map(mapRow)),
          nextCursor: result.data.nextCursor ?? result.data.data.map(mapRow).at(-1)?.id,
          hasMore: result.data.has_more && result.data.data.length > 0,
        }
      })
    })
    return () => {
      cancelled = true
    }
  }, [resetKey, attempt])

  const loadMore = React.useCallback(() => {
    const { load: loadPage, toRow: mapRow, state: current } = latest.current
    if (current.pending || current.error || !current.hasMore) return
    if (inFlight.current?.key === current.key) return
    const key = current.key
    const cursor = current.nextCursor
    if (!cursor) return
    const token = {}
    inFlight.current = { key, token }
    setState((previous) =>
      previous.key === key
        ? { ...previous, loadingMore: true, loadMoreError: null }
        : previous
    )
    void pageResult(loadPage, cursor).then((result) => {
      if (inFlight.current?.token !== token) return
      inFlight.current = null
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
    setState(firstPageState(latest.current.state.key))
    setAttempt((value) => value + 1)
  }, [])

  return {
    rows: state.rows,
    pending: state.pending,
    error: state.error,
    hasMore: state.hasMore,
    loadingMore: state.loadingMore,
    loadMoreError: state.loadMoreError,
    loadMore,
    retry,
  }
}
