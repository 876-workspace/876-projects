import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import type { UpdateSavedViewInput } from '@876/projects/contracts'

type Context = { params: Promise<{ viewId: string }> }

export async function GET(_request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { viewId } = await params
  const result = await projects.savedViews.retrieve(auth.orgId, viewId)
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}

export async function PATCH(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const { viewId } = await params
  const body = (await request.json().catch(() => null)) as UpdateSavedViewInput | null
  if (!body) {
    return apiJson({ error: 'Body is required.' }, { status: 422 })
  }
  const result = await projects.savedViews.update(auth.orgId, viewId, body)
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}

export async function DELETE(_request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const { viewId } = await params
  const result = await projects.savedViews.delete(auth.orgId, viewId)
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}
