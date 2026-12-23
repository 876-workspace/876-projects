import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { WORK_HANDOFF_LIST_MAX } from '@876/projects/contracts'
import { z } from 'zod'
import { searchParamsOf, serviceFailure } from '@/app/api/_lib/reporting-api'
import { handoffsClosedAfter } from '@/features/agents/handoffs/handoff-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { AGENTS_FLAG } from '@/lib/features'

const querySchema = z.strictObject({
  projectId: z.string().trim().min(1).max(200).optional(),
})

/** Open handoffs and those closed in the last day. The answer never holds a key. */
export async function GET(request: Request) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.view',
    feature: AGENTS_FLAG,
  })
  if (auth.response) return auth.response
  const parsed = querySchema.safeParse(searchParamsOf(request))
  if (!parsed.success)
    return apiJson({ error: 'Enter a valid Project.' }, { status: 422 })
  const result = await projects.delivery.workHandoffs.list(auth.orgId, {
    ...parsed.data,
    state: 'all',
    closedAfter: handoffsClosedAfter(Math.floor(Date.now() / 1000)),
    limit: WORK_HANDOFF_LIST_MAX,
    signal: request.signal,
  })
  if (result.error)
    return serviceFailure(result.error, 'Work outside 876 could not be loaded.')
  return Response.json(
    { data: { handoffs: result.data.data }, error: null },
    { headers: { 'cache-control': 'private, no-store' } }
  )
}
