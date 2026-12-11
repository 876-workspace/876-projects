/** Build the next link from the server page, not its visible subset. */
export function issueNextPageHref(
  baseHref: string,
  hasMore: boolean,
  page: readonly { id: string }[]
): string | null {
  const lastRow = page.at(-1)
  if (!hasMore || !lastRow) return null
  const separator = baseHref.includes('?') ? '&' : '?'
  return `${baseHref}${separator}cursor=${encodeURIComponent(lastRow.id)}`
}
