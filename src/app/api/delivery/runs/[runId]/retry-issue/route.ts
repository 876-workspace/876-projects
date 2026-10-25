import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ runId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'issues.edit',
  })
  if (auth.response) return auth.response
  const { runId } = await params
  const result = await projects.delivery.runs.retryIssueLifecycle(
    auth.orgId,
    runId,
    auth.userId
  )
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
  })
}
