import { apiJson } from '@876/core/api'
import { z } from 'zod'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { serviceFailure, searchParamsOf } from '@/app/api/_lib/reporting-api'

const querySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(5),
  liveOnly: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  starting_after: z.string().trim().min(1).optional(),
})

export async function GET(request: Request) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.view',
  })
  if (auth.response) return auth.response

  const parsed = querySchema.safeParse(searchParamsOf(request))
  if (!parsed.success)
    return apiJson(
      { error: 'Enter a valid active work limit.' },
      { status: 422 }
    )

  const result = await projects.delivery.active.list(auth.orgId, {
    limit: parsed.data.limit,
    liveOnly: parsed.data.liveOnly,
    startingAfter: parsed.data.starting_after,
  })
  if (result.error)
    return serviceFailure(result.error, 'Active work could not be loaded.')

  return apiJson(
    { data: result.data },
    {
      headers: {
        'cache-control': 'private, no-store',
        'x-server-time': String(Math.floor(Date.now() / 1000)),
      },
    }
  )
}
