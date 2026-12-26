import type { IssueListScope } from '@876/projects/list-views'
import {
  applyViewStateToSearchParams,
  type ViewCondition,
  type ViewSort,
} from '@876/projects/views'

/** The page that lists the Issues of one record, or of the workspace. */
export function issueListPath(scope: IssueListScope = {}): string {
  const path = (section: string, id: string) =>
    `/${section}/${encodeURIComponent(id)}`
  if (scope.project) return `${path('projects', scope.project)}/issues`
  if (scope.cycleId) return path('cycles', scope.cycleId)
  if (scope.goalId) return path('goals', scope.goalId)
  if (scope.label) return path('labels', scope.label)
  return '/issues'
}

/**
 * A link to the Issues list on one of its standard views, narrowed by further
 * conditions. Every link into the list goes through here, so a link always
 * says which view and filter it opens.
 */
export function issuesHref(
  view: 'active' | 'mine' | 'created' | 'started' | 'completed' | 'all',
  {
    conditions = [],
    sort,
    path = issueListPath(),
  }: { conditions?: ViewCondition[]; sort?: ViewSort; path?: string } = {}
): string {
  const params = applyViewStateToSearchParams(new URLSearchParams(), {
    view: `system:${view}`,
    ...(conditions.length ? { filter: { logic: 'and', conditions } } : {}),
    ...(sort ? { sort } : {}),
  })
  return `${path}?${params}`
}

/** The counts of Issues that overviews show and open. */
export type IssueHeadline =
  'open' | 'in-progress' | 'blocked' | 'overdue' | 'completed'

/** The Issues one headline count is about, by the count's own rule. */
export function headlineIssuesHref(
  headline: IssueHeadline | 'all',
  /** Epoch seconds the count was read at. */
  now: number,
  {
    conditions = [],
    path,
  }: { conditions?: ViewCondition[]; path?: string } = {}
): string {
  switch (headline) {
    case 'open':
      return issuesHref('active', { conditions, path })
    case 'in-progress':
      return issuesHref('started', { conditions, path })
    case 'completed':
    case 'all':
      return issuesHref(headline, { conditions, path })
    case 'blocked':
      return issuesHref('active', {
        conditions: [
          ...conditions,
          { field: 'blocked', operator: 'is', value: true },
        ],
        path,
      })
    case 'overdue':
      return issuesHref('active', {
        conditions: [
          ...conditions,
          {
            field: 'dueDate',
            operator: 'before',
            value: new Date(now * 1000).toISOString(),
          },
        ],
        path,
      })
  }
}
