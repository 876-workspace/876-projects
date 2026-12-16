import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

export async function GET(
  request: Request,
  context: { params: Promise<{ repositoryId: string; number: string }> }
) {
  const auth = await requireApiAccess({
    module: 'git-diffs',
    permission: 'issues.view',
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
  void request
  const result = await projects.code.pullRequestFiles(
    auth.orgId,
    decodeURIComponent(p.repositoryId),
    number
  )
  if (result.error)
    return apiJson(
      { data: null, error: result.error },
      { status: projectsErrorStatus(result.error.code) }
    )
  return apiJson({ data: result.data })
}
