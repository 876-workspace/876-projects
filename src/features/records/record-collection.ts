import {
  RECORD_COLLECTION_VIEW,
  recordCollectionParams,
  withRecordCollectionParams,
} from '@/components/ui/lib/collection-params'

/** The record a list was kept inside, as a record's address carries it. */
const SCOPE_PARAMS = [
  ['project', 'c_project'],
  ['team', 'c_team'],
  ['goalId', 'c_goal'],
  ['cycleId', 'c_cycle'],
  ['label', 'c_label'],
] as const

export type RecordListScope = Partial<
  Record<(typeof SCOPE_PARAMS)[number][0], string>
>

export function recordListScope(
  search: Pick<URLSearchParams, 'get'>
): RecordListScope {
  return Object.fromEntries(
    SCOPE_PARAMS.flatMap(([key, param]) => {
      const value = search.get(param)
      return value ? [[key, value]] : []
    })
  )
}

/**
 * A record's address as opened from a list: it keeps the list's view, filter,
 * sort, search and record, so the page can step to the next record and go back
 * to the same list. `basePath` is the collection the record lives under.
 */
export function recordInListHref(
  href: string,
  basePath: string,
  list: { params: URLSearchParams; scope: RecordListScope }
): string {
  const [path, query] = withRecordCollectionParams(
    href,
    list.params,
    basePath
  ).split('?')
  const search = new URLSearchParams(query)
  for (const [key, param] of SCOPE_PARAMS) {
    const value = list.scope[key]
    if (value) search.set(param, value)
  }
  return search.size ? `${path}?${search}` : path!
}

/** The list a record was opened from; null when it was opened on its own. */
export function readRecordCollection(search: URLSearchParams) {
  if (!search.has(RECORD_COLLECTION_VIEW)) return null
  return {
    params: recordCollectionParams(search),
    scope: recordListScope(search),
  }
}
