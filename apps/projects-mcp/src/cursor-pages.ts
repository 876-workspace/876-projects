import type { ClientError } from '@876/projects/contracts'

export type CursorPage<T> = {
  data: T[]
  has_more: boolean
  total_count: number | null
}

/**
 * Continuation contract for cursor traversals. `hasMore: true` always
 * carries a usable cursor; `hasMore: false` means this traversal read
 * everything the API reports after the starting cursor.
 */
export type Continuation =
  | {
      hasMore: false
      next: null
    }
  | {
      hasMore: true
      next: string
    }

export type CollectStop =
  /** The final page reported `has_more: false`; nothing remains. */
  | 'exhausted'
  /** The item cap cut the traversal; `next` resumes after the last item. */
  | 'item-cap'
  /** The size budget cut the traversal; `next` resumes after the last item. */
  | 'size-budget'

export type CursorCollection<T> = {
  items: T[]
  startedAfter: string | null

  /**
   * Informational global count only. NEVER use this to determine
   * completion: it describes the whole collection, not the requested
   * continuation window, and it shifts when records change mid-traversal.
   */
  totalCount: number | null

  stoppedBy: CollectStop
} & Continuation

export type CollectCursorPagesResult<T> =
  | { data: CursorCollection<T>; error: null }
  | { data: null; error: ClientError }

/**
 * The API reported `has_more: true` but the traversal cannot advance:
 * an empty page, a missing page identity, or a cursor echo. Surfacing
 * this as an error keeps agents from mistaking a stuck traversal for
 * complete evidence.
 */
export const PAGINATION_STALLED_CODE = 'pagination-stalled'

/**
 * Intake context guard for collected threads. A walk stops with a
 * resumable cursor before the item that would exceed this many content
 * bytes, so a long thread cannot flood model context even when the
 * item cap would allow it.
 */
export const MAX_INTAKE_CONTENT_BYTES = 128 * 1024

function paginationStalled(cursor: string | undefined): ClientError {
  return {
    code: PAGINATION_STALLED_CODE,
    message:
      cursor === undefined
        ? 'Pagination stalled: the API reported more results but the first page cannot advance the cursor.'
        : `Pagination stalled: the API reported more results after ${cursor} but the page cannot advance the cursor.`,
  }
}

/**
 * Walks cursor pages oldest-first up to `maxTotal` items so intake tools
 * return complete collections instead of one silent page. Completion
 * follows the final page's `has_more` flag only; `total_count` is kept
 * for display and never drives the `hasMore` decision.
 *
 * An optional `sizeBudget` bounds rendered model context independently
 * of the item cap: traversal stops before the item that would exceed
 * `maxBytes`, keeping `next` resumable. The first item is always
 * emitted so a single oversized record still advances the cursor.
 */
export async function collectCursorPages<T extends { id: string }>(input: {
  fetchPage: (page: {
    limit: number
    startingAfter?: string
  }) => Promise<
    { data: CursorPage<T>; error: null } | { data: null; error: ClientError }
  >
  pageSize: number
  maxTotal: number
  startingAfter?: string
  sizeBudget?: {
    maxBytes: number
    sizeOf: (item: T) => number
  }
}): Promise<CollectCursorPagesResult<T>> {
  const cap = Math.min(Math.max(Math.floor(input.maxTotal), 1), 1000)
  const byteCap =
    input.sizeBudget === undefined
      ? null
      : Math.max(Math.floor(input.sizeBudget.maxBytes), 1)
  const sizeOf = input.sizeBudget?.sizeOf ?? (() => 0)
  const startedAfter = input.startingAfter ?? null
  const items: T[] = []
  let totalCount: number | null = null
  let cursor: string | undefined = input.startingAfter
  let bytes = 0

  const complete = (stoppedBy: CollectStop): CollectCursorPagesResult<T> => {
    if (stoppedBy === 'exhausted')
      return {
        data: {
          items,
          startedAfter,
          totalCount,
          stoppedBy,
          hasMore: false,
          next: null,
        },
        error: null,
      }
    const next = items[items.length - 1]?.id
    if (next === undefined)
      return { data: null, error: paginationStalled(cursor) }
    return {
      data: {
        items,
        startedAfter,
        totalCount,
        stoppedBy,
        hasMore: true,
        next,
      },
      error: null,
    }
  }

  for (;;) {
    const page = await input.fetchPage({
      limit: Math.min(input.pageSize, cap - items.length),
      ...(cursor !== undefined ? { startingAfter: cursor } : {}),
    })
    if (page.error !== null) return { data: null, error: page.error }
    if (totalCount === null) totalCount = page.data.total_count
    const data = page.data.data
    const lastId = data.length > 0 ? data[data.length - 1]?.id : undefined
    if (
      page.data.has_more &&
      (data.length === 0 || lastId === undefined || lastId === cursor)
    )
      return { data: null, error: paginationStalled(cursor) }

    let stopped: Extract<CollectStop, 'item-cap' | 'size-budget'> | null = null
    for (const item of data) {
      if (items.length >= cap) {
        stopped = 'item-cap'
        break
      }
      const size = byteCap === null ? 0 : sizeOf(item)
      if (byteCap !== null && items.length > 0 && bytes + size > byteCap) {
        stopped = 'size-budget'
        break
      }
      items.push(item)
      bytes += size
    }
    if (stopped !== null) return complete(stopped)
    if (items.length >= cap)
      return complete(page.data.has_more ? 'item-cap' : 'exhausted')
    if (!page.data.has_more) return complete('exhausted')
    if (lastId === undefined)
      return { data: null, error: paginationStalled(cursor) }
    cursor = lastId
  }
}
