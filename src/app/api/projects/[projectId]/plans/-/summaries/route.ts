import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { serviceFailure } from '@/app/api/_lib/reporting-api'

const querySchema = z.strictObject({
  issueId: z.string().min(1).optional(),
  runId: z.string().min(1).optional(),
  startingAfter: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})

export async function GET(
  request: Request,
  context: {
    params: Promise<{ projectId: string }>
  }
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const query = querySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams)
  )
  if (!query.success)
    return apiJson({ error: 'Invalid plan filters.' }, { status: 422 })
  const { projectId } = await context.params
  const result = await projects.plans.summaries(
    auth.orgId,
    decodeURIComponent(projectId),
    {
      ...query.data,
      signal: request.signal,
    }
  )
  if (result.error)
    return serviceFailure(result.error, 'Documents could not be loaded.')
  return apiJson(result, { headers: { 'Cache-Control': 'private, no-store' } })
}
