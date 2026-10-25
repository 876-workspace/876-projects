import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { planWorkSchema } from '@876/projects/contracts'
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
  const parsed = planWorkSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success)
    return apiJson({ error: 'Choose valid work details.' }, { status: 422 })
  const permission =
    parsed.data.action === 'create-issues'
      ? await requireApiAccess({
          module: 'issues',
          permission: 'issues.create',
        })
      : parsed.data.action === 'create-goal'
        ? await requireApiAccess({
            module: 'delivery',
            permission: 'projects.create',
          })
        : await requireApiAccess({
            module: 'delivery',
            permission: 'delivery.manage',
          })
  if (permission.response) return permission.response
  const { projectId, planId } = await params
  const result = await projects.plans.createWork(
    auth.orgId,
    projectId,
    planId,
    parsed.data,
    auth.userId
  )
  return apiJson(result, { status: result.error ? 400 : 201 })
}
