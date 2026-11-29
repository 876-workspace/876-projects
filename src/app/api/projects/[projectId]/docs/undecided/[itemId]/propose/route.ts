import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

/** A person proposes a Decision from an Undecided item. Same access as reviewing a Decision. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string; itemId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'issues.edit',
  })
  if (auth.response) return auth.response
  const { projectId, itemId } = await params
  const result = await projects.docs.proposeDecision(
    auth.orgId,
    projectId,
    itemId,
    { signal: request.signal }
  )
  if (result.error)
    return apiJson(
      { data: null, error: result.error },
      { status: projectsErrorStatus(result.error.code) }
    )
  return apiJson(result)
}
