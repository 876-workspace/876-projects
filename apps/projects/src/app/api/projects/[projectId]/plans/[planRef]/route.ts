import 'server-only'
import { apiJson } from '@876/core/api'
import { planUpdateSchema } from '@876/projects/contracts'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ projectId: string; planRef: string }> }
) {
  const auth = await requireApiAccess({
    module: 'projects',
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
  const { projectId, planRef } = await params
  const result = await projects.plans.update(auth.orgId, projectId, planRef, {
    ...parsed.data,
    authorUserId: auth.userId,
  })
  return apiJson(result, { status: result.error ? 400 : 200 })
}
