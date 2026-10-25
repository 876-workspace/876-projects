import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { bulkUpdateIssuesInputSchema } from '@876/projects/contracts'
import type { NextRequest } from 'next/server'

import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

export async function PATCH(request: NextRequest) {
  const auth: ApiContext = await requireApiAccess({
    module: 'issues',
    permission: 'issues.edit',
  })
  if (auth.response) return auth.response

  const body = await request.json().catch(() => null)
  const parsed = bulkUpdateIssuesInputSchema.safeParse(body)
  if (!parsed.success)
    return apiJson(
      { error: 'Select 1–100 unique issues and 1–10 valid changes.' },
      { status: 422, code: 'projects/bulk-issue-update-invalid' }
    )

  const result = await projects.issues.bulkUpdate(auth.orgId, parsed.data)
  if (result.error)
    return apiJson(
      { error: result.error.message },
      {
        status: projectsErrorStatus(result.error.code),
        code: result.error.code,
      }
    )
  return apiJson({ data: result.data })
}
