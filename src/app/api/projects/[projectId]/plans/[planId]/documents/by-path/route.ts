import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

export const runtime = 'nodejs'

export async function GET(
  request: Request,
  context: { params: Promise<{ projectId: string; planId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { planId } = await context.params
  const result = await projects.plans.documents.get(
    auth.orgId,
    planId,
    new URL(request.url).searchParams.get('path') ?? '',
    { signal: request.signal }
  )
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}
