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
  completed: completedScopeSchema.optional(),
})

function invalidView() {
  return apiJson(
    { error: 'Choose a valid completed-work view.' },
    { status: 422 }
  )
}

export async function GET(request: Request) {
  const dashboard = await requireApiPermission('dashboard.view')
  if (dashboard.response) return dashboard.response

  const auth = await requireApiAccess({
    module: 'issues',
    permission: 'issues.view',
  })
  if (auth.response) return auth.response

  const parsed = querySchema.safeParse(searchParamsOf(request))
  if (!parsed.success) return invalidView()

  const result = await projects.homeDashboard.retrieve(
    auth.orgId,
    {
      assigneeUserId: auth.userId,
      ...(parsed.data.completed
        ? { completedScope: parsed.data.completed }
        : {}),
    },
    { signal: request.signal }
  )
  // The service refuses a view it does not offer this viewer.
  if (result.error?.code === 'projects/invalid-issue-filter')
    return invalidView()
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
