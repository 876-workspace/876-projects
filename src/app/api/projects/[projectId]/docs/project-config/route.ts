import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { docsProjectConfigInputSchema } from '@876/projects/contracts'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'documentation',
    permission: 'docs.maintain',
  })
  if (auth.response) return auth.response
  const parsed = docsProjectConfigInputSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success)
    return apiJson(
      { error: 'Select one or more supported archetypes.' },
      { status: 422 }
    )
  const { projectId } = await params
  const result = await projects.docs.updateProjectConfig(
    auth.orgId,
    projectId,
    parsed.data,
    { signal: request.signal }
  )
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
  })
}
