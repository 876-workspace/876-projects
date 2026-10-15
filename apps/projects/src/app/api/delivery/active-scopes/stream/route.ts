import { serviceFailure } from '@/app/api/_lib/reporting-api'
import { createActiveDeliveryScopeStream } from '@/features/live-execution/lib/active-delivery-stream'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { LIVE_DELIVERY_FLAG } from '@/lib/features'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

const STREAM_LIMIT = 25

async function readActiveScopes(organizationId: string, signal: AbortSignal) {
  const result = await projects.delivery.active.scopes(
    organizationId,
    {
      limit: STREAM_LIMIT,
    },
    { signal }
  )
  if (result.error || !result.data)
    throw new Error(result.error?.message ?? 'Active delivery is unavailable.')
  return result.data.data
}

export async function GET(request: Request) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.view',
    feature: LIVE_DELIVERY_FLAG,
  })
  if (auth.response) return auth.response

  const initial = await projects.delivery.active.scopes(
    auth.orgId,
    {
      limit: STREAM_LIMIT,
    },
    { signal: request.signal }
  )
  if (initial.error || !initial.data)
    return serviceFailure(initial.error, 'Active delivery could not be loaded.')

  const stream = createActiveDeliveryScopeStream({
    initialScopes: initial.data.data,
    readScopes: (signal) => readActiveScopes(auth.orgId, signal),
    signal: request.signal,
  })

  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'private, no-cache, no-store, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    },
  })
}
