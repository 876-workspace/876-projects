import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { githubConfigInputSchema } from '@876/projects/external-work-items'

export async function PUT(
  request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'integrations',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const parsed = githubConfigInputSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success)
    return apiJson(
      { error: 'Provide valid GitHub configuration.' },
      { status: 422 }
    )
  const p = await context.params
  const result = await projects.externalWorkItems.setConfig(
    auth.orgId,
    p.projectId,
    {
      ...parsed.data,
      actorUserId: auth.userId,
    }
  )
  if (result.error)
    return apiJson(
      { data: null, error: result.error },
      { status: projectsErrorStatus(result.error.code) }
    )
  return apiJson({ data: result.data })
}
