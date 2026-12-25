import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'

import { projects } from '@/lib/clients/projects'
import {
  authorizeListView,
  badViewRequest,
  readViewCountsParams,
  viewFailure,
} from '@/lib/views/view-api'

/** Record counts of a list's views, or of one view's groups. */
export async function GET(request: Request) {
  const search = new URL(request.url).searchParams
  const access = await authorizeListView(
    search.get('resource'),
    search.get('project')
  )
  if (access.response) return access.response
  const params = readViewCountsParams(search, access.resource)
  if (params.error !== undefined) return badViewRequest(params.error)
  const result = await projects.listViews.counts(
    access.orgId,
    access.resource,
    params,
    access.actor
  )
  if (result.error) return viewFailure(result.error)
  return apiJson({ data: result.data })
}
