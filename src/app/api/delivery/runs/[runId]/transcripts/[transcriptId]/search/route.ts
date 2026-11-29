import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'

import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { serviceFailure } from '@/app/api/_lib/reporting-api'

const paramsSchema = z.strictObject({
  runId: z.string().trim().min(1),
  transcriptId: z.string().trim().min(1),
})

const querySchema = z.strictObject({
  query: z.string().trim().min(1).max(200),
  limit: z.string().regex(/^\d+$/).transform(Number).optional(),
})

export async function GET(
  request: Request,
  context: {
    params: Promise<{ runId: string; transcriptId: string }>
  }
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
      (query.data.limit < 1 || query.data.limit > 20))
  )
    return apiJson({ error: 'Enter a valid transcript search.' }, { status: 422 })

  const result = await projects.delivery.agentArtifacts.searchTranscript(
    auth.orgId,
    params.data.runId,
    params.data.transcriptId,
    query.data.query,
    {
      actorUserId: auth.userId,
      ...(query.data.limit !== undefined ? { limit: query.data.limit } : {}),
    }
  )
  if (result.error || !result.data)
    return serviceFailure(result.error, 'Transcript search failed.')
  return apiJson({ data: result.data })
}
