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
  since: z.string().min(1),
  orchestrator: z.string().min(1).optional(),
  scope: z.enum(['mine', 'team']).optional(),
  project: z.string().min(1).optional(),
  machine: z.string().min(1).optional(),
  harness: z.string().min(1).optional(),
  limit: z.coerce.number().int().positive().optional(),
})

export async function GET(request: Request) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.view',
    feature: AGENTS_FLAG,
  })
  if (auth.response) return auth.response
  const parsed = querySchema.safeParse(liveQueryOf(request))
  if (!parsed.success) return invalidLiveQuery()
  const result = await projects.live.changes(auth.orgId, parsed.data, {
    signal: request.signal,
  })
  return liveAnswer(result, 'Changes could not be loaded.')
}
