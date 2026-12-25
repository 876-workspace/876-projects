import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'

import { projects } from '@/lib/clients/projects'
import {
  authorizeListView,
  badViewRequest,
  readListScope,
  readViewListParams,
  viewFailure,
} from '@/lib/views/view-api'

/** One page of a planning list's rows. Issues have a route of their own. */
export async function GET(request: Request) {
  const search = new URL(request.url).searchParams
  const access = await authorizeListView(
    search.get('resource'),
    search.get('project')
  )
  if (access.response) return access.response
  if (access.resource === 'projects.issues')
    return badViewRequest('Issues are read at /api/issues.')
  const params = readViewListParams(search, access.resource)
  if (params.error !== undefined) return badViewRequest(params.error)
  const result = await projects.listViews.rows(
    access.orgId,
    access.resource,
    { ...params, scope: readListScope(search) },
    access.actor
  )
  if (result.error) return viewFailure(result.error)
  return apiJson({
    data: {
      data: result.data.data,
      has_more: result.data.has_more,
      totals: result.data.totals,
    },
  })
}
