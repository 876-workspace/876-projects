import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'

import { projects } from '@/lib/clients/projects'
import {
  authorizeListView,
  readListScope,
  viewFailure,
} from '@/lib/views/view-api'

/** The fields a list can be filtered on, with the options of its scope. */
export async function GET(request: Request) {
  const search = new URL(request.url).searchParams
  const access = await authorizeListView(
    search.get('resource'),
    search.get('project')
  )
  if (access.response) return access.response
  const result = await projects.listViews.fields(
    access.orgId,
    access.resource,
    {
      ...access.actor,
      // An Issue list offers the same choices everywhere.
      ...(access.resource === 'projects.issues'
        ? {}
        : { scope: readListScope(search) }),
    }
  )
  if (result.error) return viewFailure(result.error)
  return apiJson({ data: result.data })
}
