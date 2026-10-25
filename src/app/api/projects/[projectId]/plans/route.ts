import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { planCreateSchema } from '@876/projects/contracts'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const parsed = planCreateSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (
    !parsed.success ||
    parsed.data.authorUserId ||
    parsed.data.authorExecutionId
  )
    return apiJson({ error: 'Enter a valid Plan.' }, { status: 422 })
  const { projectId } = await params
  const result = await projects.plans.create(auth.orgId, projectId, {
    ...parsed.data,
    authorUserId: auth.userId,
  })
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 201,
  })
}
