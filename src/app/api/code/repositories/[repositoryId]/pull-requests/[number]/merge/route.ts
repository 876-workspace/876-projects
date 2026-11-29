import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

export async function POST(
  request: Request,
  context: { params: Promise<{ repositoryId: string; number: string }> }
) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const p = await context.params
  const number = Number(p.number)
  if (!Number.isSafeInteger(number) || number <= 0)
    return apiJson(
      {
        data: null,
        error: {
          code: 'projects/invalid-request',
          message: 'Invalid pull request number.',
        },
      },
      { status: 400 }
    )
  const body = (await request.json().catch(() => null)) as {
    expectedHeadSha?: string
    method?: 'merge' | 'squash' | 'rebase'
  } | null
  const result = await projects.code.mergePullRequest(
    auth.orgId,
    decodeURIComponent(p.repositoryId),
    number,
    {
      expectedHeadSha: body?.expectedHeadSha ?? '',
      method: body?.method,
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
