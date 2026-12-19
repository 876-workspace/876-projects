import {
  DATA_TABLE_DEFAULT_LIMIT,
  resolveDataTableLimit,
} from './data-table-limit'
import { resolveListView, type ListView } from './list-view'

export type CollectionLayout = ListView
export type CollectionState = {
  view: string
  q?: string
  cursor?: string
  beforeCursor?: string
  limit: number
  layout: CollectionLayout
}

type CollectionParams = Pick<URLSearchParams, 'get'>
const cursorKeys = [
  'cursor',
  'beforeCursor',
  'after',
  'before',
  'starting_after',
  'ending_before',
] as const

export function readCollectionState(
  params: CollectionParams,
  options: {
    views: readonly string[]
    defaultView: string
    layouts?: readonly CollectionLayout[]
  }
): CollectionState {
  const requested = params.get('status')
  const cursor = params.get('cursor') || undefined
  return {
    view:
      requested && options.views.includes(requested)
        ? requested
        : options.defaultView,
    q: params.get('q')?.trim().slice(0, 200) || undefined,
    cursor,
    beforeCursor: cursor ? undefined : params.get('beforeCursor') || undefined,
    limit: resolveDataTableLimit(params.get('limit') ?? undefined),
    layout: resolveListView(
      params.get('layout') ?? undefined,
      options.layouts ?? ['table']
    ),
  }
}

export function collectionQuery(
  state: CollectionState,
  defaults: { view: string }
): string {
  const params = new URLSearchParams()
  if (state.view !== defaults.view) params.set('status', state.view)
  const q = state.q?.trim().slice(0, 200)
  if (q) params.set('q', q)
  if (state.cursor) params.set('cursor', state.cursor)
  else if (state.beforeCursor) params.set('beforeCursor', state.beforeCursor)
  if (state.limit !== DATA_TABLE_DEFAULT_LIMIT)
    params.set('limit', String(state.limit))
  if (state.layout !== 'table') params.set('layout', state.layout)
  return params.toString()
}

/**
 * The query parameters that describe a collection: view (`status` on lists not
 * yet on 876 Views, `view`, `filter`, `sort`, `columns` and `group` on lists
 * that are, D06), search, page and layout. Record-tab parameters (a customer's transaction currency, say) are
 * not in this list, so they never ride along to another record or back to the
 * list.
 */
const collectionParamKeys = [
  'status',
  'view',
  'ctx',
  'filter',
  'sort',
  'columns',
  'group',
  'density',
  'wrapText',
  'q',
  ...cursorKeys,
  'limit',
  'layout',
] as const

function collectionSearch(
  params: Pick<URLSearchParams, 'get'> | null | undefined
): string {
  if (!params) return ''
  const next = new URLSearchParams()
  for (const key of collectionParamKeys) {
    const value = params.get(key)
    if (value || ((key === 'sort' || key === 'group') && value === ''))
      next.set(key, value)
  }
  return next.toString()
}

/**
 * A link to a collection, or to one of its records, that keeps the
 * collection's view, search and page. Only allowlisted parameters are copied;
 * `basePath` and `recordId` are the only path input.
 */
export function collectionHref(
  basePath: string,
  params: Pick<URLSearchParams, 'get'> | null | undefined,
  recordId?: string
): string {
  const path = recordId
    ? `${basePath.replace(/\/+$/, '')}/${encodeURIComponent(recordId)}`
    : basePath
  const search = collectionSearch(params)
  return search ? `${path}?${search}` : path
}

/**
 * Adds the current collection parameters to an internal `href` that has no
 * query of its own. A link that already carries a query is returned as is.
 */
export function withCollectionParams(
  href: string,
  params: Pick<URLSearchParams, 'get'> | null | undefined
): string {
  if (href.includes('?') || href.includes('#')) return href
  const search = collectionSearch(params)
  return search ? `${href}?${search}` : href
}

/** Builds links to `basePath` and its records from the current URL. */
export const RECORD_CONTEXT_MAX_URL_LENGTH = 1500
const contextToken = /^[a-f0-9-]{36}$/i
export const RECORD_COLLECTION_VIEW = 'c_view'
const recordPrefix = 'c_'

export function recordCollectionParams(
  params?: CollectionParams | null,
  view?: string
): URLSearchParams {
  // Detail tabs may own their own search or even a separate view (Customer
  // Requests). A namespace lets their query coexist with the parent list.
  const result = params?.get(RECORD_COLLECTION_VIEW)
    ? new URLSearchParams(collectionSearch({ get: (key) => params.get(recordPrefix + key) }))
    : new URLSearchParams(collectionSearch(params))
  for (const cursor of cursorKeys) result.delete(cursor)
  result.delete('limit')
  if (view) {
    result.set('view', view)
    result.delete('status')
  }
  return result
}

type ContextStorage = Pick<Storage, 'getItem' | 'setItem'>

export function compactRecordCollectionParams(
  params: URLSearchParams,
  scope: string,
  storage: ContextStorage,
  createId: () => string
): URLSearchParams {
  const filter = params.get('filter')
  if (!filter || params.toString().length <= RECORD_CONTEXT_MAX_URL_LENGTH)
    return params
  try {
    const id = createId()
    if (!contextToken.test(id)) return params
    storage.setItem(`876.collection:${scope}:${id}`, filter)
    const next = new URLSearchParams(params)
    next.delete('filter')
    next.set('ctx', id)
    return next
  } catch {
    // Keep the original context if access to storage is denied.
    return params
  }
}

export function expandRecordCollectionParams(
  params: URLSearchParams,
  scope: string,
  storage?: Pick<Storage, 'getItem'>
): { params: URLSearchParams; missingDraft: boolean } {
  const next = new URLSearchParams(params)
  const id = next.get('ctx')
  next.delete('ctx')
  if (!id || next.has('filter')) return { params: next, missingDraft: false }
  let filter: string | null = null
  try {
    if (contextToken.test(id))
      filter = storage?.getItem(`876.collection:${scope}:${id}`) ?? null
  } catch {
    // A denied or missing lookup uses the explicit base view only.
  }
  if (filter !== null) next.set('filter', filter)
  return { params: next, missingDraft: filter === null }
}

/** Copy only the collection context, keeping a tab's own query and fragment. */
export function withRecordCollectionParams(
  href: string,
  params?: CollectionParams | null,
  basePath?: string
): string {
  if (!href.startsWith('/') || href.startsWith('//')) return href
  const url = new URL(href, 'https://collection.invalid')
  const context = recordCollectionParams(params)
  const isRecord = basePath && url.pathname.startsWith(`${basePath}/`) && context.has('view')
  for (const [key, value] of context) {
    const target = isRecord ? recordPrefix + key : key
    if (!url.searchParams.has(target)) url.searchParams.set(target, value)
  }
  return `${url.pathname}${url.search}${url.hash}`
}

/** Compute long-document links after mount; do not write to storage during render. */
