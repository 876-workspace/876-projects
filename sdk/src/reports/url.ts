import { reportRunQuerySchema, type ReportRunQuery } from './query.js'

export const REPORT_URL_MAX_FILTER_CHARS = 8192

/** An export query: a run query without paging, since an export holds every row. */
export type ReportExportQuery = Omit<ReportRunQuery, 'limit' | 'cursor'>

export function reportQueryToSearchParams(
  query: ReportExportQuery
): URLSearchParams {
  const params = new URLSearchParams({
    key: query.key,
    scope: query.scope.type,
  })
  if (query.scope.type !== 'organization') params.set('scopeId', query.scope.id)
  if (query.timezone) params.set('timezone', query.timezone)
  if (query.period) {
    params.set('period', query.period.key)
    if (query.period.from !== undefined)
      params.set('from', String(query.period.from))
    if (query.period.to !== undefined) params.set('to', String(query.period.to))
  }
  if (query.columns) params.set('columns', query.columns.join(','))
  if (query.group) params.set('group', query.group.join(','))
  if (query.sort?.length)
    params.set(
      'sort',
      query.sort.map((sort) => `${sort.field}:${sort.direction}`).join(',')
    )
  if (query.filters) params.set('filters', JSON.stringify(query.filters))
  return params
}

const URL_KEYS = new Set([
  'key',
  'scope',
  'scopeId',
  'timezone',
  'period',
  'from',
  'to',
  'columns',
  'group',
  'sort',
  'filters',
])

/** The inverse of `reportQueryToSearchParams`; `null` when the parameters are not a query. */
export function reportQueryFromSearchParams(
  input: URLSearchParams | Readonly<Record<string, unknown>>
): ReportExportQuery | null {
  const entries: [string, unknown][] =
    input instanceof URLSearchParams
      ? [...input.entries()]
      : Object.entries(input)
  const params = new Map<string, string>()
  for (const [name, value] of entries) {
    if (!URL_KEYS.has(name) || typeof value !== 'string' || params.has(name))
      return null
    params.set(name, value)
  }

  let filters: unknown
  const raw = params.get('filters')
  if (raw !== undefined) {
    if (raw.length > REPORT_URL_MAX_FILTER_CHARS) return null
    try {
      filters = JSON.parse(raw)
    } catch {
      return null
    }
  }
  const number = (name: string) =>
    params.has(name) ? Number(params.get(name) || Number.NaN) : undefined
  const list = (name: string) => params.get(name)?.split(',')
  const type = params.get('scope')
  const period = params.get('period')

  const parsed = reportRunQuerySchema.safeParse({
    key: params.get('key'),
    scope:
      type === 'organization' && !params.has('scopeId')
        ? { type }
        : { type, id: params.get('scopeId') },
    timezone: params.get('timezone'),
    period:
      period === undefined && !params.has('from') && !params.has('to')
        ? undefined
        : { key: period, from: number('from'), to: number('to') },
    columns: list('columns'),
    group: list('group'),
    sort: list('sort')?.map((entry) => {
      const [field, direction] = entry.split(':')
      return { field, direction }
    }),
    filters,
  })
  return parsed.success ? parsed.data : null
}
