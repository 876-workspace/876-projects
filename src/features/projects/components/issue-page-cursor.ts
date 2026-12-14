/** The next boundary comes from the raw server page, not the visible rows. */
export function issueNextCursor(hasMore: boolean, page: readonly { id: string }[]): string | null {
  return hasMore ? (page.at(-1)?.id ?? null) : null
}

export function issuePhonePage<T extends { id: string }>(page: { data: T[]; has_more: boolean }) {
  const nextCursor = issueNextCursor(page.has_more, page.data)
  return { ...page, ...(nextCursor ? { nextCursor } : {}) }
}

/** Build the next link from the server page, not its visible subset. */
export function issueNextPageHref(
  baseHref: string,
  hasMore: boolean,
  page: readonly { id: string }[]
): string | null {
  const cursor = issueNextCursor(hasMore, page)
  if (!cursor) return null
  const separator = baseHref.includes('?') ? '&' : '?'
  return `${baseHref}${separator}cursor=${encodeURIComponent(cursor)}`
}
