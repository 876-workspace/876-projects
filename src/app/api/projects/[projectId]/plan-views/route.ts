import 'server-only'

import { savedPlanViewFilterSchema } from '@876/projects/contracts'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'

import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

type Context = { params: Promise<{ projectId: string }> }
const writeSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  filters: savedPlanViewFilterSchema,
})
const updateSchema = writeSchema.extend({ id: z.string().trim().min(1).max(160) })
const deleteSchema = z.strictObject({ id: z.string().trim().min(1).max(160) })

export async function POST(request: Request, { params }: Context) {
  const auth = await requireApiAccess({ module: 'delivery', permission: 'projects.view' })
  if (auth.response) return auth.response
  const input = writeSchema.safeParse(await request.json().catch(() => null))
  if (!input.success) return apiJson({ error: 'Enter a name and valid Plans filters.' }, { status: 422 })
  const { projectId } = await params
  const result = await projects.savedViews.create(auth.orgId, {
    subjectType: 'plan', scopeType: 'project', scopeId: projectId,
    visibility: 'personal', ...input.data,
  }, { actorUserId: auth.userId })
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data }, { status: 201 })
}

async function checkedView(orgId: string, userId: string, projectId: string, id: string) {
  const result = await projects.savedViews.retrieve(orgId, id, { actorUserId: userId })
  if (result.error?.code && result.error.code !== 'projects/saved-view-not-found')
    return projectsFailure(result.error)
  if (!result.data || result.data.subjectType !== 'plan' ||
      result.data.scopeType !== 'project' || result.data.scopeId !== projectId ||
      result.data.ownerUserId !== userId || result.data.visibility !== 'personal') {
    return apiJson({ error: 'Plans view not found.' }, { status: 404 })
  }
  return null
}

export async function PATCH(request: Request, { params }: Context) {
  const auth = await requireApiAccess({ module: 'delivery', permission: 'projects.view' })
  if (auth.response) return auth.response
  const input = updateSchema.safeParse(await request.json().catch(() => null))
  if (!input.success) return apiJson({ error: 'Enter a valid Plans view update.' }, { status: 422 })
  const { projectId } = await params
  const { id, ...update } = input.data
  const denied = await checkedView(auth.orgId, auth.userId, projectId, id)
  if (denied) return denied
  const result = await projects.savedViews.update(auth.orgId, id, update, { actorUserId: auth.userId })
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}

export async function DELETE(request: Request, { params }: Context) {
  const auth = await requireApiAccess({ module: 'delivery', permission: 'projects.view' })
  if (auth.response) return auth.response
  const input = deleteSchema.safeParse(await request.json().catch(() => null))
  if (!input.success) return apiJson({ error: 'Choose a Plans view to delete.' }, { status: 422 })
  const { projectId } = await params
  const denied = await checkedView(auth.orgId, auth.userId, projectId, input.data.id)
  if (denied) return denied
  const result = await projects.savedViews.delete(auth.orgId, input.data.id, { actorUserId: auth.userId })
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}
