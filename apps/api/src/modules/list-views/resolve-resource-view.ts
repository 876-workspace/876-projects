import type { ResourceViewsDefinition, ViewGroup } from '@876/projects/views'

import type { ProjectsError } from '../../http/errors.js'
import type { ViewFieldMap, ViewSortMap } from '../../platform/views/compile.js'
import {
  mixedParams,
  mixedParamsError,
  resolveListQuery,
  selectsView,
  type ListViewParams,
  type ResolvedListQuery,
} from '../../platform/views/resolve-list-query.js'
import type { ListViewer } from './list-views.access.js'
import { savedViewReader, viewerTimeZone } from './saved-view-reader.js'

/**
 * The view a list request selects, or null when it selects none. The older
 * query fields may not be combined with a view.
 */
export async function resolveResourceView(input: {
  organizationId: string
  tenantId: string
  resource: ResourceViewsDefinition
  sortMap: ViewSortMap
  fieldMap: (
    filter: ViewGroup | undefined
  ) => ViewFieldMap | Promise<ViewFieldMap>
  query: Record<string, unknown> & ListViewParams
  legacy: readonly string[]
  viewer: ListViewer
}): Promise<
  | { data: ResolvedListQuery | null; error: null }
  | { data: null; error: ProjectsError }
> {
  const view = {
    view: input.query.view,
    filter: input.query.filter,
    sort: input.query.sort,
  }
  if (!selectsView(view)) return { data: null, error: null }
  const mixed = mixedParams(input.query, input.legacy)
  if (mixed.length > 0) return { data: null, error: mixedParamsError(mixed) }

  return resolveListQuery({
    resource: input.resource,
    fieldMap: input.fieldMap,
    sortMap: input.sortMap,
    query: view,
    viewer: input.viewer,
    readSavedView: savedViewReader(input.tenantId, input.viewer),
    timeZone: await viewerTimeZone(input.organizationId, input.viewer.userId),
  })
}
