import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

const updateReleaseUnitSchema = z.strictObject({
  packageName: z.string().trim().min(1).max(214).nullable().optional(),
  repositoryId: z.string().trim().min(1).nullable().optional(),
  sourcePath: z.string().trim().min(1).max(500).nullable().optional(),
  distribution: z
    .enum(['npm', 'tarball', 'netlify', 'vercel', 'container', 'store', 'none'])
    .optional(),
  tagPrefix: z.string().trim().min(1).max(214).optional(),
  releasePolicy: z.enum(['manual', 'train']).optional(),
  deployConfig: z.record(z.string(), z.unknown()).nullable().optional(),
  notesTemplate: z.string().max(20_000).nullable().optional(),
  publicChangelog: z.boolean().optional(),
})

type Context = { params: Promise<{ projectId: string; unitId: string }> }

export async function GET(_request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { projectId, unitId } = await params
  const result = await projects.releaseUnits.retrieve(
    auth.orgId,
    projectId,
    unitId
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}

export async function PATCH(request: Request, { params }: Context) {
  const raw = await request.json().catch(() => null)
  const parsed = updateReleaseUnitSchema.safeParse(raw)
  if (!parsed.success)
    return apiJson({ error: 'Invalid release unit update.' }, { status: 422 })

  const permission =
    parsed.data.publicChangelog !== undefined ? 'settings.edit' : 'projects.edit'
  const auth = await requireApiAccess({
    module: 'projects',
    permission,
  })
  if (auth.response) return auth.response

  const { projectId, unitId } = await params
  const result = await projects.releaseUnits.update(
    auth.orgId,
    projectId,
    unitId,
    parsed.data
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}
