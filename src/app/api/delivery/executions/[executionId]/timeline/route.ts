import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ executionId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.view',
  })
  if (auth.response) return auth.response
  const { executionId } = await params
  const cursor = new URL(request.url).searchParams.get('cursor')
  const result = await projects.runtime.timeline(auth.orgId, executionId, {
    limit: 200,
    ...(cursor === null ? {} : { cursor }),
  })
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}
