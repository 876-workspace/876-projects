import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { serviceFailure, searchParamsOf } from '@/app/api/_lib/reporting-api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { AGENTS_FLAG } from '@/lib/features'

const querySchema = z.strictObject({
  state: z.enum(['live', 'ended', 'all']).default('live'),
  harness: z.string().min(1).optional(),
  projectId: z.string().min(1).optional(),
  rootId: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
})

export async function GET(request: Request) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.view',
    feature: AGENTS_FLAG,
  })
  if (auth.response) return auth.response
  const parsed = querySchema.safeParse(searchParamsOf(request))
  if (!parsed.success)
    return apiJson(
      { error: 'Enter valid agent session filters.' },
      { status: 422 }
    )
  const result = await projects.agentSessions.list(auth.orgId, parsed.data, {
    signal: request.signal,
  })
  if (result.error)
    return serviceFailure(result.error, 'Agents could not be loaded.')
  return Response.json(
    { data: result.data, error: null },
    { headers: { 'cache-control': 'private, no-store' } }
  )
}
