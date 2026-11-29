import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { githubPublicationInputSchema } from '@876/projects/external-work-items'

export async function POST(
  request: Request,
  context: { params: Promise<{ issueRef: string }> }
) {
  const auth = await requireApiAccess({
    module: 'issues',
    permission: 'issues.view',
  })
  if (auth.response) return auth.response
  const parsed = githubPublicationInputSchema.safeParse(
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
  const result = await projects.externalWorkItems.preview(
    auth.orgId,
    decodeURIComponent(issueRef),
    parsed.data
  )
  if (result.error)
    return apiJson(
      { data: null, error: result.error },
      { status: projectsErrorStatus(result.error.code) }
    )
  return apiJson({ data: result.data })
}
