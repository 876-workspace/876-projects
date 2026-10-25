import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { planUpdateSchema } from '@876/projects/contracts'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

export const runtime = 'nodejs'

type Context = { params: Promise<{ projectId: string; planId: string }> }

export async function GET(request: Request, context: Context) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { projectId, planId } = await context.params
  const result = await projects.plans.retrieve(
    auth.orgId,
    decodeURIComponent(projectId),
    decodeURIComponent(planId),
    { signal: request.signal }
  )
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ projectId: string; planId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const parsed = planUpdateSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (
    !parsed.success ||
    parsed.data.authorUserId ||
    parsed.data.authorExecutionId
  )
    return apiJson({ error: 'Enter a valid Plan update.' }, { status: 422 })
  const { projectId, planId } = await params
  const result = await projects.plans.update(auth.orgId, projectId, planId, {
    ...parsed.data,
    authorUserId: auth.userId,
  })
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
  })
}
