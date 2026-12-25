import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import {
  duplicateListViewSchema,
  listViewIdSchema,
} from '@876/projects/list-views'

import { projects } from '@/lib/clients/projects'
import {
  authorizeSavedView,
  badViewRequest,
  viewFailure,
  withOwnerNames,
} from '@/lib/views/view-api'

type Context = { params: Promise<{ id: string }> }

export async function POST(request: Request, context: Context) {
  const id = listViewIdSchema.safeParse((await context.params).id)
  const input = duplicateListViewSchema.safeParse(
    await request.json().catch(() => ({}))
  )
  if (!id.success || !input.success) return badViewRequest('Invalid view.')
  const access = await authorizeSavedView(id.data)
  if (access.response) return access.response
  const result = await projects.listViews.duplicate(
    access.orgId,
    id.data,
    input.data,
    access.actor
  )
  if (result.error) return viewFailure(result.error)
  const [view] = await withOwnerNames(access.orgId, [result.data])
  return apiJson({ data: view }, { status: 201 })
}
