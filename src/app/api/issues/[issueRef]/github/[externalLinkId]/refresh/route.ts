import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

export async function POST(
  _request: Request,
  context: { params: Promise<{ issueRef: string; externalLinkId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'issues',
    permission: 'issues.edit',
  })
  if (auth.response) return auth.response
  const p = await context.params
  const result = await projects.externalWorkItems.refresh(
    auth.orgId,
    decodeURIComponent(p.issueRef),
    p.externalLinkId,
    auth.userId
  )
  if (result.error)
    return apiJson(
      { data: null, error: result.error },
      { status: projectsErrorStatus(result.error.code) }
    )
  return apiJson({ data: result.data })
}
