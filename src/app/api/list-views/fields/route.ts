import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'

import { projects } from '@/lib/clients/projects'
import { authorizeListView, viewFailure } from '@/lib/views/view-api'

/** The fields a list can be filtered on, with this organization's options. */
export async function GET(request: Request) {
  const access = await authorizeListView(
    new URL(request.url).searchParams.get('resource')
  )
  if (access.response) return access.response
  const result = await projects.listViews.fields(
    access.orgId,
    access.resource,
    access.actor
  )
  if (result.error) return viewFailure(result.error)
  return apiJson({ data: result.data })
}
