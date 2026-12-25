import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { createListViewSchema } from '@876/projects/list-views'

import { projects } from '@/lib/clients/projects'
import {
  authorizeListView,
  badViewRequest,
  viewFailure,
  withOwnerNames,
} from '@/lib/views/view-api'

export async function GET(request: Request) {
  const search = new URL(request.url).searchParams
  const access = await authorizeListView(
    search.get('resource'),
    search.get('projectId')
  )
  if (access.response) return access.response
  const result = await projects.listViews.list(access.orgId, {
    resource: access.resource,
    projectId: search.get('projectId') ?? undefined,
    ...access.actor,
  })
  if (result.error) return viewFailure(result.error)
  return apiJson({
    data: await withOwnerNames(access.orgId, result.data.data),
  })
}

export async function POST(request: Request) {
  const input = createListViewSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!input.success) return badViewRequest('Invalid view.')
  const access = await authorizeListView(
    input.data.resource,
    input.data.projectId
  )
  if (access.response) return access.response
  const result = await projects.listViews.create(
    access.orgId,
    input.data,
    access.actor
  )
  if (result.error) return viewFailure(result.error)
  const [view] = await withOwnerNames(access.orgId, [result.data])
  return apiJson({ data: view }, { status: 201 })
}
