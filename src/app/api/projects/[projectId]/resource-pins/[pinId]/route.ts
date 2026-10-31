import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

const updateSchema = z.strictObject({
  title: z.string().trim().min(1).max(200).optional(),
  position: z.number().int().nonnegative().optional(),
})
type Context = { params: Promise<{ projectId: string; pinId: string }> }

export async function PATCH(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const { projectId, pinId } = await params
  const input = updateSchema.safeParse(await request.json().catch(() => null))
  if (!input.success)
    return apiJson({ error: 'Enter a valid resource update.' }, { status: 422 })
  const result = await projects.resourcePins.update(
    auth.orgId,
    projectId,
    pinId,
    input.data
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}

export async function DELETE(_request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const { projectId, pinId } = await params
  const result = await projects.resourcePins.delete(
    auth.orgId,
    projectId,
    pinId
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}
