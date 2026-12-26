import { LIVE_STATES } from '@876/projects/contracts'
import { z } from 'zod'
import {
  invalidLiveQuery,
  liveAnswer,
  liveQueryOf,
} from '@/app/api/_lib/live-api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { AGENTS_FLAG } from '@/lib/features'

const querySchema = z.strictObject({
  'state[]': z.array(z.enum(LIVE_STATES)).optional(),
  parent: z.string().min(1).optional(),
  limit: z.coerce.number().int().positive().optional(),
  starting_after: z.string().min(1).optional(),
  'expand[]': z.array(z.string()).optional(),
})

export async function GET(
  request: Request,
  context: { params: Promise<{ orchestratorId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.view',
    feature: AGENTS_FLAG,
  })
  if (auth.response) return auth.response
  const parsed = querySchema.safeParse(liveQueryOf(request))
  if (!parsed.success) return invalidLiveQuery()
  const { 'state[]': state, 'expand[]': expand, ...query } = parsed.data
  const { orchestratorId } = await context.params
  const result = await projects.live.orchestrators.agents(
    auth.orgId,
    orchestratorId,
    { ...query, state, expand },
    { signal: request.signal }
  )
  return liveAnswer(result, 'Agents could not be loaded.')
}
