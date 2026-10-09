import { apiJson } from '@876/core/api'
import { z } from 'zod'
import { serviceFailure, searchParamsOf } from '@/app/api/_lib/reporting-api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

const querySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(25),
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
      { error: 'Enter a valid active delivery scope limit.' },
      { status: 422 }
    )

  const result = await projects.delivery.active.scopes(
    auth.orgId,
    parsed.data,
    {
      signal: request.signal,
    }
  )
  if (result.error)
    return serviceFailure(result.error, 'Active delivery could not be loaded.')

  return apiJson(
    { data: result.data },
    { headers: { 'cache-control': 'private, no-store' } }
  )
}
