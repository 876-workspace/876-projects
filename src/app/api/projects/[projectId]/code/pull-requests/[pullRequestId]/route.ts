import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

export const runtime = 'nodejs'

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string; pullRequestId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { projectId, pullRequestId } = await context.params
  const result = await projects.code.projectPullRequest(
    auth.orgId,
    decodeURIComponent(projectId),
    decodeURIComponent(pullRequestId)
  )
  if (result.error)
    return apiJson(
      { data: null, error: result.error },
      { status: projectsErrorStatus(result.error.code) }
    )
  return apiJson({ data: result.data })
}
