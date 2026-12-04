const PAGINATION_CURSOR_PARAMS = [
  'page',
  'after',
  'before',
  'cursor',
  'starting_after',
  'startingAfter',
] as const

export type FilterQueryInput =
  URLSearchParams | Readonly<Record<string, string | string[] | undefined>>

export function toSearchParams(input: FilterQueryInput): URLSearchParams {
  if (input instanceof URLSearchParams) {
    return new URLSearchParams(input.toString())
  }
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(input)) {
    if (typeof value === 'string') {
      if (value !== '') params.set(key, value)
    } else if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== '') params.append(key, item)
      }
    }
  }
  return params
}

/**
 * Build a filter option href from the current query params: preserve existing
 * params (such as `q`), set or clear only `paramKey`, and drop pagination
 * cursors so a changed filter starts on the first page.
 */
export function buildFilterHref(
  basePath: string,
  currentParams: FilterQueryInput,
  paramKey: string,
  value: string,
  defaultValue?: string
): string {
  const params = toSearchParams(currentParams)
  if (value === defaultValue) {
    params.delete(paramKey)
  } else {
    params.set(paramKey, value)
  }
  return buildParamsUrl(basePath, params)
}

export function buildParamsUrl(
  basePath: string,
  params: URLSearchParams
): string {
  for (const cursor of PAGINATION_CURSOR_PARAMS) params.delete(cursor)
  const query = params.toString()
  return query ? `${basePath}?${query}` : basePath
}
