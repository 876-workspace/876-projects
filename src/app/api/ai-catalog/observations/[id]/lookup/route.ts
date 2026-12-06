import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.manage',
  })
  if (auth.response) return auth.response

  const { id } = await params
  const result = await projects.delivery.catalog.lookupObservation(
    auth.orgId,
    id
  )
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}
