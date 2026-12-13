import { completedScopeSchema } from '@876/projects/contracts'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'

import { serviceFailure, searchParamsOf } from '@/app/api/_lib/reporting-api'
import {
  requireApiAccess,
  requireApiPermission,
} from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

const querySchema = z.strictObject({
  completed: completedScopeSchema.default('everyone'),
})

export async function GET(request: Request) {
  const dashboard = await requireApiPermission('dashboard.view')
  if (dashboard.response) return dashboard.response

  const auth = await requireApiAccess({
    module: 'issues',
    permission: 'issues.view',
  })
  if (auth.response) return auth.response

  const parsed = querySchema.safeParse(searchParamsOf(request))
  if (!parsed.success)
    return apiJson(
      { error: 'Choose a valid completed-issues scope.' },
      { status: 422 }
    )

  const result = await projects.homeDashboard.retrieve(
    auth.orgId,
    {
      assigneeUserId: auth.userId,
      completedScope: parsed.data.completed,
    },
    { signal: request.signal }
  )
  if (result.error)
    return serviceFailure(
      result.error,
      'Recently completed issues could not be loaded.'
    )

  return apiJson(
    { data: result.data.recentlyCompleted, error: null },
    {
      headers: { 'cache-control': 'private, no-store' },
    }
  )
}
