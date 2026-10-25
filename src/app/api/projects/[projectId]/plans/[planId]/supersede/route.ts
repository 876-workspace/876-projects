import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { planSupersedeSchema } from '@876/projects/contracts'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string; planId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const parsed = planSupersedeSchema
    .omit({ authorUserId: true, authorExecutionId: true })
    .safeParse(await request.json().catch(() => null))
  if (!parsed.success)
    return apiJson(
      { error: 'Choose valid plans and a target.' },
      { status: 422 }
    )
  const { projectId, planId } = await params
  const result = await projects.plans.supersede(auth.orgId, projectId, planId, {
    ...parsed.data,
    authorUserId: auth.userId,
  })
  return apiJson(result, { status: result.error ? 400 : 201 })
}
