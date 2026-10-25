import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'

import { serviceFailure } from '@/app/api/_lib/reporting-api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

const paramsSchema = z.strictObject({
  runId: z.string().trim().min(1),
  traceId: z.string().trim().min(1),
})

const numericQuery = z.string().regex(/^\d+$/).transform(Number)
const querySchema = z.strictObject({
  event: z.string().trim().min(1).max(80).optional(),
  tool: z.string().trim().min(1).max(120).optional(),
  agentId: z.string().trim().min(1).max(200).optional(),
  failedOnly: z.enum(['0', '1']).optional(),
  from: numericQuery.optional(),
  to: numericQuery.optional(),
  limit: numericQuery.optional(),
})

export async function GET(
  request: Request,
  context: { params: Promise<{ runId: string; traceId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.transcripts',
  })
  if (auth.response) return auth.response

  const params = paramsSchema.safeParse(await context.params)
  const query = querySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams)
  )
  if (
    !params.success ||
    !query.success ||
    (query.data.limit !== undefined &&
      (query.data.limit < 1 || query.data.limit > 100)) ||
    (query.data.from !== undefined && query.data.from < 0) ||
    (query.data.to !== undefined && query.data.to < 0) ||
    (query.data.from !== undefined &&
      query.data.to !== undefined &&
      query.data.from > query.data.to)
  )
    return apiJson({ error: 'Enter valid trace filters.' }, { status: 422 })

  const result = await projects.delivery.agentArtifacts.listTraceEvents(
    auth.orgId,
    params.data.runId,
    params.data.traceId,
    {
      actorUserId: auth.userId,
      ...(query.data.event ? { event: query.data.event } : {}),
      ...(query.data.tool ? { tool: query.data.tool } : {}),
      ...(query.data.agentId ? { agentId: query.data.agentId } : {}),
      failedOnly: query.data.failedOnly === '1',
      ...(query.data.from !== undefined ? { from: query.data.from } : {}),
      ...(query.data.to !== undefined ? { to: query.data.to } : {}),
      ...(query.data.limit !== undefined ? { limit: query.data.limit } : {}),
    }
  )
  if (result.error || !result.data)
    return serviceFailure(result.error, 'Trace events could not be loaded.')
  return apiJson({ data: result.data })
}
