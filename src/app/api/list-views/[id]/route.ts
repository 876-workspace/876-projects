import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import {
  listViewIdSchema,
  updateListViewSchema,
} from '@876/projects/list-views'

import { projects } from '@/lib/clients/projects'
import {
  authorizeSavedView,
  badViewRequest,
  viewFailure,
  withOwnerNames,
} from '@/lib/views/view-api'

type Context = { params: Promise<{ id: string }> }

export async function GET(_request: Request, context: Context) {
  const id = listViewIdSchema.safeParse((await context.params).id)
  if (!id.success) return badViewRequest('Invalid view.')
  const access = await authorizeSavedView(id.data)
  if (access.response) return access.response
  const [view] = await withOwnerNames(access.orgId, [access.view])
  return apiJson({ data: view })
}

export async function PATCH(request: Request, context: Context) {
  const id = listViewIdSchema.safeParse((await context.params).id)
  const input = updateListViewSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!id.success || !input.success) return badViewRequest('Invalid view.')
  const access = await authorizeSavedView(id.data)
  if (access.response) return access.response
  const result = await projects.listViews.update(
    access.orgId,
    id.data,
    input.data,
    access.actor
  )
  if (result.error) return viewFailure(result.error)
  const [view] = await withOwnerNames(access.orgId, [result.data])
  return apiJson({ data: view })
}

export async function DELETE(_request: Request, context: Context) {
  const id = listViewIdSchema.safeParse((await context.params).id)
  if (!id.success) return badViewRequest('Invalid view.')
  const access = await authorizeSavedView(id.data)
  if (access.response) return access.response
  const result = await projects.listViews.delete(
    access.orgId,
    id.data,
    access.actor
  )
  if (result.error) return viewFailure(result.error)
  return apiJson({ data: result.data })
}
