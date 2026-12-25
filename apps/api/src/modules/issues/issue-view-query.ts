import type { ViewSort, ViewGroup } from '@876/projects/views'
import { issueViews } from '@876/projects/views'

import type { PrismaWhere } from '../../platform/views/compile.js'
import {
  filterConditions,
  mixedParams,
  mixedParamsError,
  resolveListQuery,
  selectsView,
  type ListViewParams,
} from '../../platform/views/resolve-list-query.js'
import type { ProjectsError } from '../../http/errors.js'
import {
  savedViewReader,
  viewerTimeZone,
  type ListViewer,
} from '../list-views/index.js'
import { ISSUE_SORT_MAP, issueFieldMap } from './issue-view-fields.js'

/** The older list fields, which may not be combined with a view. */
export const LEGACY_ISSUE_PARAMS = [
  'status',
  'status_ids',
  'priority',
  'assignee',
  'creator',
  'label',
  'parent',
  'goalId',
  'cycleId',
  'releaseId',
  'release',
  'typeKey',
  'workKind',
  'github',
  'order',
  'updated_since',
  'claimed',
] as const

/**
 * The view part of an Issue list request. A `filter` that starts with `{` is
 * the older filter JSON, which still works on its own.
 */
export function issueViewParams(query: ListViewParams): {
  view: ListViewParams
  legacyFilter: string | undefined
} {
  const legacy = query.filter?.startsWith('{') ? query.filter : undefined
  return {
    view: {
      view: query.view,
      sort: query.sort,
      filter: legacy === undefined ? query.filter : undefined,
    },
    legacyFilter: legacy,
  }
}

export type IssueViewMatch = {
  where: PrismaWhere
  sort: ViewSort
  /** The view asks about archived Issues, so they are not hidden first. */
  includesArchived: boolean
}

const asksForArchived = (filter: ViewGroup | undefined) =>
  filterConditions(filter).some((condition) => condition.field === 'archived')

/**
 * The view a request selects, or null when it selects none. Any part that does
 * not resolve is an error: the list is never returned unfiltered instead.
 */
export async function resolveIssueView(input: {
  organizationId: string
  tenantId: string
  query: Record<string, unknown> & ListViewParams
  viewer: ListViewer
}): Promise<
  | { data: IssueViewMatch | null; error: null }
  | { data: null; error: ProjectsError }
> {
  const { view, legacyFilter } = issueViewParams(input.query)
  if (!selectsView(view)) return { data: null, error: null }

  const mixed = mixedParams(input.query, LEGACY_ISSUE_PARAMS)
  if (legacyFilter !== undefined) mixed.push('filter' as (typeof mixed)[number])
  if (mixed.length > 0) return { data: null, error: mixedParamsError(mixed) }

  const resolved = await resolveListQuery({
    resource: issueViews,
    fieldMap: () => issueFieldMap(input.tenantId),
    sortMap: ISSUE_SORT_MAP,
    query: view,
    viewer: input.viewer,
    readSavedView: savedViewReader(input.tenantId, input.viewer),
    timeZone: await viewerTimeZone(input.organizationId, input.viewer.userId),
  })
  if (resolved.error !== null) return resolved
  return {
    data: {
      where: resolved.data.where,
      sort: resolved.data.sort,
      includesArchived: asksForArchived(resolved.data.filter),
    },
    error: null,
  }
}
