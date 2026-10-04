import 'server-only'
import { apiJson } from '@876/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export async function GET(
  request: Request,
  context: { params: Promise<{ reportId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.view',
  })
  if (auth.response) return auth.response
  const { reportId } = await context.params
  const result = await projects.delivery.reports.retrieve(
    auth.orgId,
    reportId,
    { signal: request.signal }
  )
  return apiJson(result, {
    headers: { 'Cache-Control': 'private, no-store' },
    status: result.error
      ? result.error.code === 'projects/execution-report-not-found'
        ? 404
        : 400
      : 200,
  })
}
