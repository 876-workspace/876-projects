import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { githubPublishInputSchema } from '@876/projects/external-work-items'

export async function POST(
  request: Request,
  context: { params: Promise<{ issueRef: string }> }
) {
  const auth = await requireApiAccess({
    module: 'issues',
    permission: 'issues.edit',
  })
  if (auth.response) return auth.response
  const parsed = githubPublishInputSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success)
    return apiJson(
      {
        error: 'Provide valid reviewed formal issue content.',
        code: 'projects/invalid-request',
      },
      { status: 422 }
    )
  const { issueRef } = await context.params
  const result = await projects.externalWorkItems.publish(
    auth.orgId,
    decodeURIComponent(issueRef),
    { ...parsed.data, actorUserId: auth.userId }
  )
  if (result.error)
    return apiJson(
      { data: null, error: result.error },
      { status: projectsErrorStatus(result.error.code) }
    )
  return apiJson({ data: result.data })
}
