import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ issueRef: string }> }
) {
  const auth = await requireApiAccess({
    module: 'issues',
    permission: 'issues.edit',
  })
  if (auth.response) return auth.response
  const { issueRef } = await params
  const result = await projects.issues.archive(auth.orgId, issueRef, {
    actor: { type: 'user', id: auth.userId },
  })
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
  })
}
