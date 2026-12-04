import { relativePeriodKeySchema } from '@876/projects/metrics'
import {
  availableColumns,
  parseReportQuery,
  reportQueryFromSearchParams,
  reportQueryToSearchParams,
  REPORT_MAX_LIMIT,
  type ReportDefinition,
  type ReportExportQuery,
  type ReportRunQuery,
} from '@876/projects/reports'

export type SearchParams = Record<string, string | string[] | undefined>

/** Every choice the viewer holds. All of it is in the URL. */
export type ViewerState = {
  query: ReportExportQuery
  compare: boolean
  cursor: string | null
  /** The saved report this view was opened from. */
  saved?: string
  hideChart?: boolean
}

export type ViewerStateResult =
  | { kind: 'ready'; state: ViewerState }
  /** The report has no organization scope and none is chosen yet. */
  | { kind: 'needs-scope' }
  | { kind: 'invalid'; message: string }

const VIEWER_ONLY = new Set(['compare', 'cursor', 'saved', 'chart'])

export function parseViewerState(
  definition: ReportDefinition,
  searchParams: SearchParams
): ViewerStateResult {
  const params: Record<string, unknown> = { key: definition.key }
  let compare = false
  let cursor: string | null = null
  let saved: string | undefined
  let hideChart = false
  for (const [name, value] of Object.entries(searchParams)) {
    if (value === undefined) continue
    if (name === 'key')
      return { kind: 'invalid', message: 'The report link is not valid.' }
    if (!VIEWER_ONLY.has(name)) params[name] = value
    else if (name === 'compare') compare = value === 'previous'
    else if (name === 'chart') hideChart = value === 'hidden'
    else if (typeof value !== 'string' || !value) continue
    else if (name === 'saved') saved = value
    else cursor = value
  }
  if (params.scope === undefined) {
    if (!definition.scopes.includes('organization'))
      return { kind: 'needs-scope' }
    params.scope = 'organization'
  }
  const query = reportQueryFromSearchParams(params)
  if (!query)
    return { kind: 'invalid', message: 'The report link is not valid.' }
  const parsed = parseReportQuery(definition, query)
  if (parsed.error) return { kind: 'invalid', message: parsed.error.message }
  return {
    kind: 'ready',
    state: {
      query,
      compare,
      cursor,
      ...(saved ? { saved } : {}),
      ...(hideChart ? { hideChart } : {}),
    },
  }
}

export function viewerSearchParams(state: ViewerState): URLSearchParams {
  const params = reportQueryToSearchParams(state.query)
  params.delete('key')
  if (state.query.scope.type === 'organization') params.delete('scope')
  if (state.compare) params.set('compare', 'previous')
  if (state.cursor) params.set('cursor', state.cursor)
  if (state.hideChart) params.set('chart', 'hidden')
  if (state.saved) params.set('saved', state.saved)
  return params
}

export function viewerHref(key: string, state: ViewerState): string {
  const search = viewerSearchParams(state).toString()
  return `/reports/${key}${search ? `?${search}` : ''}`
}

export function activeGroup(
  definition: ReportDefinition,
  query: ReportExportQuery
): string[] {
  return query.group ?? definition.defaultGroup ?? []
}

/** The columns the viewer shows: the chosen ones, else the definition's defaults. */
export function visibleColumnKeys(
  definition: ReportDefinition,
  query: ReportExportQuery
): string[] {
  const available = availableColumns(definition, activeGroup(definition, query))
  if (query.columns)
    return query.columns.filter((key) =>
      available.some((column) => column.key === key)
    )
  return available
    .filter((column) => column.defaultVisible)
    .map((column) => column.key)
}

/**
 * The run request. Columns are left out so every row keeps the record IDs the
 * drill-down links need; the viewer hides what was not chosen.
 */
export function runQueryOf(state: ViewerState): ReportRunQuery {
  const { columns: _columns, ...query } = state.query
  return {
    ...query,
    limit: REPORT_MAX_LIMIT,
    ...(state.cursor ? { cursor: state.cursor } : {}),
  }
}

/** The same query as the run, with the columns on screen. */
export function exportQueryOf(
  definition: ReportDefinition,
  state: ViewerState
): ReportExportQuery {
  const columns = visibleColumnKeys(definition, state.query)
  return {
    ...state.query,
    ...(columns.length > 0 ? { columns } : {}),
  }
}

export function exportHref(
  definition: ReportDefinition,
  state: ViewerState
): string {
  return `/api/reports/export?${reportQueryToSearchParams(exportQueryOf(definition, state))}`
}

/**
 * Applies a change to the query. Paging restarts, and columns or sorts that a
 * new grouping no longer carries are dropped.
 */
export function changeQuery(
  definition: ReportDefinition,
  state: ViewerState,
  patch: Partial<ReportExportQuery>
): ViewerState {
  const query: ReportExportQuery = { ...state.query, ...patch }
  const known = new Set(
    availableColumns(definition, activeGroup(definition, query)).map(
      (column) => column.key
    )
  )
  const columns = query.columns?.filter((key) => known.has(key))
  const sort = query.sort?.filter((entry) => known.has(entry.field))
  query.columns = columns?.length ? columns : undefined
  query.sort = sort?.length ? sort : undefined
  if (!query.group?.length) query.group = undefined
  return { ...state, query, cursor: null }
}

export const PERIOD_OPTIONS = relativePeriodKeySchema.options.map((key) => ({
  value: key,
  label:
    key === 'custom'
      ? 'Custom range'
      : `${key.charAt(0).toUpperCase()}${key.slice(1).replaceAll('-', ' ')}`,
}))
