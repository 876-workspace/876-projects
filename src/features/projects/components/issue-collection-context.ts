const MAX_COLLECTION_LENGTH = 3600

export function buildIssueCollection(
  back: string,
  cursor: string | undefined,
  query: string,
  hideChildren: boolean
): string | undefined {
  if (back !== '/issues' && !back.startsWith('/issues?')) return undefined
  const backParams = new URLSearchParams(back.split('?')[1])
  if (cursor) backParams.set('cursor', cursor)
  const serverParams = new URLSearchParams(query)
  if (hideChildren) serverParams.set('hide_children', 'true')
  const token = JSON.stringify([backParams.toString(), serverParams.toString()])
  return token.length <= MAX_COLLECTION_LENGTH ? token : undefined
}

export function readIssueCollection(token?: string): { back: string; query: string } | null {
  if (!token || token.length > MAX_COLLECTION_LENGTH) return null
  try {
    const value: unknown = JSON.parse(token)
    if (!Array.isArray(value) || value.length !== 2 ||
        typeof value[0] !== 'string' || typeof value[1] !== 'string') return null
    const suffix = new URLSearchParams(value[0]).toString()
    return {
      back: suffix ? `/issues?${suffix}` : '/issues',
      query: new URLSearchParams(value[1]).toString(),
    }
  } catch {
    return null
  }
}

export function issueInCollectionHref(base: string, id: string, token?: string) {
  const href = `${base}/${encodeURIComponent(id)}`
  return token && base === '/issues'
    ? `${href}?${new URLSearchParams({ collection: token })}`
    : href
}
