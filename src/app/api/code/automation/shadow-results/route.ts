import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

export async function GET() {
  const auth = await requireApiAccess({
    module: 'integrations',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const result = await projects.code.listShadowResults(auth.orgId)
  if (result.error)
    return apiJson(
      { data: null, error: result.error },
      { status: projectsErrorStatus(result.error.code) }
    )
  return apiJson({ data: result.data })
}
