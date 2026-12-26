import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { searchParamsOf, serviceFailure } from '@/app/api/_lib/reporting-api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { AGENTS_FLAG } from '@/lib/features'

const querySchema = z.strictObject({
  projectId: z.string().trim().min(1).max(200).optional(),
})

/** Open pull requests that nothing in 876 made. */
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
  const result = await projects.delivery.workHandoffs.listOutside(auth.orgId, {
    ...parsed.data,
    signal: request.signal,
  })
  if (result.error)
    return serviceFailure(result.error, 'Work outside 876 could not be loaded.')
  return Response.json(
    { data: { pullRequests: result.data.data }, error: null },
    { headers: { 'cache-control': 'private, no-store' } }
  )
}
