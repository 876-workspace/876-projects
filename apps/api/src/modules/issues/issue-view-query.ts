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

/**
 * The older list fields, which may not be combined with a view. Project, team,
 * goal, cycle and label are not here: they are the scope of a list inside
 * another record, applied beside the view.
 */
export const LEGACY_ISSUE_PARAMS = [
  'status',
  'status_ids',
  'priority',
  'assignee',
  'creator',
  'parent',
  'releaseId',
  'release',
  'typeKey',
  'workKind',
  'github',
  'order',
  'updated_since',
  'claimed',
] as const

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
  const { view, filter, sort } = input.query
  const selected = { view, filter, sort }
  if (!selectsView(selected)) return { data: null, error: null }

  const mixed = mixedParams(input.query, LEGACY_ISSUE_PARAMS)
  if (mixed.length > 0) return { data: null, error: mixedParamsError(mixed) }

  const resolved = await resolveListQuery({
    resource: issueViews,
    fieldMap: () => issueFieldMap(input.tenantId),
    sortMap: ISSUE_SORT_MAP,
    query: selected,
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
