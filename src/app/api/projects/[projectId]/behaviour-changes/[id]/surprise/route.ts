import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { behaviourChangeSurpriseInputSchema } from '@876/projects/contracts'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string; id: string }> }
) {
  const auth = await requireApiAccess({
    module: 'documentation',
    permission: 'docs.maintain',
  })
  if (auth.response) return auth.response
  const parsed = behaviourChangeSurpriseInputSchema.safeParse(
    await request.json().catch(() => ({}))
  )
  if (!parsed.success)
    return apiJson({ error: 'Invalid surprise report.' }, { status: 422 })
  const { projectId, id } = await params
  const result = await projects.knowledge.behaviourChanges.surprise(
    auth.orgId,
    projectId,
    id,
    parsed.data,
    { signal: request.signal }
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data }, { status: 201 })
}
