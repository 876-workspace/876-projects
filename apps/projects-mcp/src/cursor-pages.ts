import type { ClientError } from '@876/projects/contracts'

export type CursorPage<T> = {
  data: T[]
  has_more: boolean
  total_count: number | null
}

export type CollectedCursorPages<T> = {
  items: T[]
  totalCount: number | null
  truncated: boolean
}

export type CollectCursorPagesResult<T> =
  | { data: CollectedCursorPages<T>; error: null }
  | { data: null; error: ClientError }

/**
 * Walks cursor pages oldest-first up to `maxTotal`, so intake tools return
 * complete collections instead of one silent page. Items need stable
 * identity for the cursor; callers report `truncated` with the total
 * whenever the cap cuts the collection.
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
}): Promise<CollectCursorPagesResult<T>> {
  const cap = Math.min(Math.max(Math.floor(input.maxTotal), 1), 1000)
  const items: T[] = []
  let totalCount: number | null = null
  let hasMore = false
  let startingAfter: string | undefined = input.startingAfter

  for (;;) {
    const page = await input.fetchPage({
      limit: Math.min(input.pageSize, cap - items.length),
      ...(startingAfter !== undefined ? { startingAfter } : {}),
    })
    if (page.error !== null) return { data: null, error: page.error }
    if (totalCount === null) totalCount = page.data.total_count
    hasMore = page.data.has_more
    items.push(...page.data.data)
    if (!hasMore || items.length >= cap) break
    startingAfter = page.data.data[page.data.data.length - 1]?.id
    if (!startingAfter) break
  }

  return {
    data: {
      items,
      totalCount,
      truncated: totalCount !== null ? items.length < totalCount : hasMore,
    },
    error: null,
  }
}
