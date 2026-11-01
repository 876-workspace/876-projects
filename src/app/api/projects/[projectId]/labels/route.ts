import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

const schema = z.strictObject({
  labelIds: z.array(z.string().min(1)).max(50),
  expectedRevision: z.number().int().nonnegative().optional(),
})

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const { projectId } = await params
  const input = schema.safeParse(await request.json().catch(() => null))
  if (!input.success)
    return apiJson({ error: 'Choose valid labels.' }, { status: 422 })
  const result = await projects.projects.labels.set(
    auth.orgId,
    projectId,
    input.data
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}
