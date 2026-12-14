import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

export async function GET() {
  const auth = await requireApiAccess({
    module: 'time-tracking',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response

  const result = await projects.projects.list(auth.orgId, { limit: 100 })
  if (result.error)
    return apiJson(
      { error: result.error.message },
      { status: projectsErrorStatus(result.error.code) }
    )

  return apiJson({
    data: (result.data?.data ?? []).map(({ id, name }) => ({ id, name })),
  })
}
