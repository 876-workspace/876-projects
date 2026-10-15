import { apiJson } from '@876/core/api'
import { z } from 'zod'
import { createHash } from 'node:crypto'
import { serviceFailure, searchParamsOf } from '@/app/api/_lib/reporting-api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { LIVE_DELIVERY_FLAG } from '@/lib/features'

const querySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  includeAttention: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
})

export async function GET(request: Request) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.view',
    feature: LIVE_DELIVERY_FLAG,
  })
  if (auth.response) return auth.response

  const parsed = querySchema.safeParse(searchParamsOf(request))
  if (!parsed.success)
    return apiJson(
      { error: 'Enter a valid active delivery scope limit.' },
      { status: 422 }
    )

  const requestedAt = Math.floor(Date.now() / 1000)
  const result = await projects.delivery.active.scopes(
    auth.orgId,
    { ...parsed.data, liveDelivery: true },
    {
      signal: request.signal,
    }
  )
  if (result.error)
    return serviceFailure(result.error, 'Active delivery could not be loaded.')

  const stablePayload = JSON.stringify(result.data, (key, value: unknown) =>
    key === 'ageSeconds' || key === 'generatedAt' ? undefined : value
  )
  const etag = `"${createHash('sha256').update(stablePayload).digest('hex')}"`
  const headers = {
    'cache-control': 'private, no-cache',
    etag,
    'x-server-time': String(result.data.generatedAt ?? requestedAt),
  }
  if (request.headers.get('if-none-match') === etag)
    return new Response(null, { status: 304, headers })
  const { generatedAt, ...data } = result.data
  return Response.json(
    { data, error: null, meta: { generatedAt: generatedAt ?? requestedAt } },
    { headers }
  )
}
