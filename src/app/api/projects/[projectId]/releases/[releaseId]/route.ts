import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

const updateReleaseBodySchema = z
  .strictObject({
    name: z.string().trim().min(1).max(200).optional(),
    description: z.string().max(10000).nullable().optional(),
    status: z.enum(['planned', 'released', 'archived']).optional(),
    startDate: z.number().int().nullable().optional(),
    releaseDate: z.number().int().nullable().optional(),
    releasedAt: z.number().int().nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0)

type Context = { params: Promise<{ projectId: string; releaseId: string }> }

export async function GET(_request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { projectId, releaseId } = await params
  const result = await projects.releases.page(auth.orgId, projectId, releaseId)
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}

export async function PATCH(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const { projectId, releaseId } = await params
  const input = updateReleaseBodySchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!input.success)
    return apiJson(
      { error: 'Provide at least one valid release field to update.' },
      { status: 422 }
    )
  const result = await projects.releases.update(
    auth.orgId,
    projectId,
    releaseId,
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
  const { projectId, releaseId } = await params
  const result = await projects.releases.remove(
    auth.orgId,
    projectId,
    releaseId
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}
