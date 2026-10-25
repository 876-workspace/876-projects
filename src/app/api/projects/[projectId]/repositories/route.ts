import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { githubRepositoryAssociationInputSchema } from '@876/projects/external-work-items'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
export async function POST(
  request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const input = githubRepositoryAssociationInputSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!input.success)
    return apiJson({ error: 'Choose an existing repository.' }, { status: 422 })
  const { projectId } = await context.params
  const result = await projects.delivery.repositories.linkProject(
    auth.orgId,
    input.data.repositoryId,
    projectId
  )
  return apiJson(
    result,
    result.error
      ? { status: projectsErrorStatus(result.error.code) }
      : undefined
  )
}
