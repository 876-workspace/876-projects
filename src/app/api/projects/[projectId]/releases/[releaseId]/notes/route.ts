import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

const updateNotesBodySchema = z.strictObject({
  expectedRevision: z.number().int().min(1),
  genericStoreText: z.boolean().optional(),
  notes: z.record(z.string(), z.unknown()),
})

type Context = { params: Promise<{ projectId: string; releaseId: string }> }

export async function PATCH(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'releases.manage',
  })
  if (auth.response) return auth.response
  const { projectId, releaseId } = await params
  const input = updateNotesBodySchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!input.success) {
    return apiJson(
      { error: 'Provide expectedRevision and notes to update.' },
      { status: 422 }
    )
  }
  const result = await projects.releases.updateNotes(
    auth.orgId,
    projectId,
    releaseId,
    input.data
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}
