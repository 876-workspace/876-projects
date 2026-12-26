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
  'expand[]': z.array(z.string()).optional(),
})

export async function GET(
  request: Request,
  context: { params: Promise<{ agentId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.view',
    feature: AGENTS_FLAG,
  })
  if (auth.response) return auth.response
  const parsed = querySchema.safeParse(liveQueryOf(request))
  if (!parsed.success) return invalidLiveQuery()
  const { agentId } = await context.params
  const result = await projects.live.agents.retrieve(
    auth.orgId,
    agentId,
    { expand: parsed.data['expand[]'] },
    { signal: request.signal }
  )
  return liveAnswer(result, 'Agent could not be loaded.')
}
