export type SearchParams = Readonly<
  Record<string, string | string[] | undefined>
>

const MIN_YEAR = 1970
const MAX_YEAR = 2100

export function firstParam(
  params: SearchParams,
  key: string
): string | undefined {
  const value = params[key]
  return Array.isArray(value) ? value[0] : value
}

function validYear(year: number): boolean {
  return year >= MIN_YEAR && year <= MAX_YEAR
}

/** `YYYY-MM-DD` as UTC midnight seconds, or null when not a real date. */
export function parseIsoDay(value: string | undefined): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '')
  if (!match) return null
  const [year, month, day] = [
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
  ]
  if (!validYear(year)) return null
  const ms = Date.UTC(year, month - 1, day)
  const date = new Date(ms)
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  )
    return null
  return ms / 1000
}

export function withQuery(
  basePath: string,
  query: Record<string, string | undefined>
): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(query))
    if (value !== undefined && value !== '') search.set(key, value)
  const text = search.toString()
  if (!text) return basePath
  return `${basePath}${basePath.includes('?') ? '&' : '?'}${text}`
}
