import type { IssueListScope } from '@876/projects/list-views'

import { withRecordCollectionParams } from '@/components/ui/lib/collection-params'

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
