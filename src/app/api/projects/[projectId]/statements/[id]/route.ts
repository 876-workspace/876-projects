import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { softwareStatementPatchSchema } from '@876/projects/contracts'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ projectId: string; id: string }> }
) {
  const auth = await requireApiAccess({
    module: 'documentation',
    permission: 'docs.maintain',
  })
  if (auth.response) return auth.response
  const parsed = softwareStatementPatchSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success)
    return apiJson({ error: 'Enter a valid rule change.' }, { status: 422 })
  const { projectId, id } = await params
  const result = await projects.knowledge.statements.update(
    auth.orgId,
    projectId,
    id,
    parsed.data,
    { signal: request.signal }
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}
