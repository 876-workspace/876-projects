import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

export async function POST(_request: Request, { params }: { params: Promise<{ reportId: string }> }) {
  const auth = await requireApiAccess({ module: ['delivery', 'documentation'], anyPermission: ['docs.maintain', 'projects.edit'] })
  if (auth.response) return auth.response
  const { reportId } = await params
  const result = await projects.delivery.reports.promote(auth.orgId, reportId)
  return apiJson(result, { status: result.error ? projectsErrorStatus(result.error.code) : 200 })
}
