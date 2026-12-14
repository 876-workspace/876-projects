import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'

import { templateFailure } from '@/app/api/_lib/template-api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

export async function GET(request?: Request) {
  const auth: ApiContext = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response

  const teamId = request ? new URL(request.url).searchParams.get('teamId') : null
  const result = teamId
    ? await projects.projectTemplates.list(auth.orgId, { teamId })
    : await projects.projectTemplates.list(auth.orgId)
  if (result.error || !result.data)
    return templateFailure(result.error, 'Templates could not be loaded.')

  return apiJson({ data: result.data })
}
