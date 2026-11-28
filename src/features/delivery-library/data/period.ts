export type SearchParams = Readonly<
  Record<string, string | string[] | undefined>
>

export function firstParam(
  params: SearchParams,
  key: string
): string | undefined {
  const value = params[key]
  return Array.isArray(value) ? value[0] : value
}

export function withQuery(
  basePath: string,
  query: Record<string, string | undefined>
): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') search.set(key, value)
  }
  const text = search.toString()
  if (!text) return basePath
  return `${basePath}${basePath.includes('?') ? '&' : '?'}${text}`
}
