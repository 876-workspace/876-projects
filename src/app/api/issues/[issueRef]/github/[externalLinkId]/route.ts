import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { githubUpdateInputSchema } from '@876/projects/external-work-items'

type Context = { params: Promise<{ issueRef: string; externalLinkId: string }> }
export async function GET(_request: Request, context: Context) {
  const auth = await requireApiAccess({
    module: 'issues',
    permission: 'issues.view',
  })
  if (auth.response) return auth.response
  const p = await context.params
  const result = await projects.externalWorkItems.retrieve(
    auth.orgId,
    decodeURIComponent(p.issueRef),
    p.externalLinkId
  )
  if (result.error)
    return apiJson(
      { data: null, error: result.error },
      { status: projectsErrorStatus(result.error.code) }
    )
  return apiJson({ data: result.data })
}
export async function PATCH(request: Request, context: Context) {
  const auth = await requireApiAccess({
    module: 'issues',
    permission: 'issues.edit',
  })
  if (auth.response) return auth.response
  const parsed = githubUpdateInputSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success)
    return apiJson(
      { error: 'Provide formal content and the current remote hash.' },
      { status: 422 }
    )
  const p = await context.params
  const result = await projects.externalWorkItems.update(
    auth.orgId,
    decodeURIComponent(p.issueRef),
    p.externalLinkId,
    { ...parsed.data, actorUserId: auth.userId }
  )
  if (result.error)
    return apiJson(
      { data: null, error: result.error },
      { status: projectsErrorStatus(result.error.code) }
    )
  return apiJson({ data: result.data })
}
export async function DELETE(_request: Request, context: Context) {
  const auth = await requireApiAccess({
    module: 'issues',
    permission: 'issues.edit',
  })
  if (auth.response) return auth.response
  const p = await context.params
  const result = await projects.externalWorkItems.del(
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
