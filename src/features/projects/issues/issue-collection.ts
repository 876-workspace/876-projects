import type { ListIssuesQuery } from '@876/projects/contracts'
import type { IssueListScope } from '@876/projects/list-views'
import { decodeViewState } from '@876/projects/views'

import {
  toSearchParams,
  type FilterQueryInput,
} from '@/components/patterns/filter-href'
import {
  RECORD_COLLECTION_VIEW,
  recordCollectionParams,
  withRecordCollectionParams,
} from '@/components/ui/lib/collection-params'

import { issueListPath } from './issue-links'

const SCOPE_PARAMS = [
  ['project', 'c_project'],
  ['team', 'c_team'],
  ['goalId', 'c_goal'],
  ['cycleId', 'c_cycle'],
  ['label', 'c_label'],
] as const satisfies readonly (readonly [keyof IssueListScope, string])[]

/** An Issue's page, without a list behind it. */
export const issueHref = (identifier: string) =>
  `/issues/${encodeURIComponent(identifier)}`

/**
 * An Issue's page as opened from a list: the address keeps the list's view,
 * filter, sort, search and record, so the page can step to the next Issue and
 * go back to the same list.
 */
export function issueInListHref(
  identifier: string,
  list: { params: URLSearchParams; scope: IssueListScope }
): string {
  const href = withRecordCollectionParams(
    issueHref(identifier),
    list.params,
    '/issues'
  )
  const [path, query] = href.split('?')
  const search = new URLSearchParams(query)
  for (const [key, param] of SCOPE_PARAMS) {
    const value = list.scope[key]
    if (value) search.set(param, value)
  }
  return search.size ? `${path}?${search}` : href
}

/** The list an Issue's page was opened from. */
export type IssueCollection = {
  /**
   * The list's own query, or null when its filter did not travel in the
   * address: then there is no next Issue rather than a wrong one.
   */
  query: ListIssuesQuery | null
  back: string
  hrefFor: (identifier: string) => string
}

export function readIssueCollection(
  input: FilterQueryInput
): IssueCollection | null {
  const search = toSearchParams(input)
  if (!search.has(RECORD_COLLECTION_VIEW)) return null
  const params = recordCollectionParams(search)
  const scope: IssueListScope = {}
  for (const [key, param] of SCOPE_PARAMS) {
    const value = search.get(param)
    if (value) scope[key] = value
  }
  const decoded = decodeViewState(params, undefined)
  const { team, ...rest } = scope
  return {
    query:
      decoded.state && !params.has('ctx')
        ? {
            view: decoded.state.view,
            filter: decoded.state.filter,
            sort: decoded.state.sort,
            q: params.get('q') ?? undefined,
            ...rest,
            ...(team ? { teamId: team } : {}),
          }
        : null,
    back: `${issueListPath(scope)}?${params}`,
    hrefFor: (identifier) => issueInListHref(identifier, { params, scope }),
  }
}
