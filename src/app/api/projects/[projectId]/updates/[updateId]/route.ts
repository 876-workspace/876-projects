import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

const updateSchema = z.strictObject({
  health: z.enum(['on-track', 'at-risk', 'off-track']).optional(),
  body: z.string().max(50000).optional(),
  contentFormat: z.enum(['markdown', 'richdoc']).optional(),
  content: z.unknown().optional(),
})
type Context = { params: Promise<{ projectId: string; updateId: string }> }

export async function PATCH(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const { projectId, updateId } = await params
  const input = updateSchema.safeParse(await request.json().catch(() => null))
  if (!input.success)
    return apiJson({ error: 'Enter a valid update.' }, { status: 422 })
  const result = await projects.statusUpdates.update(
    auth.orgId,
    projectId,
    updateId,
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
  const { projectId, updateId } = await params
  const result = await projects.statusUpdates.delete(
    auth.orgId,
    projectId,
    updateId
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}
