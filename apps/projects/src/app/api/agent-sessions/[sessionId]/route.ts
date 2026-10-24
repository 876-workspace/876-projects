import { serviceFailure } from '@/app/api/_lib/reporting-api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { LIVE_DELIVERY_FLAG } from '@/lib/features'

export async function GET(
  request: Request,
  context: { params: Promise<{ sessionId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.view',
    feature: LIVE_DELIVERY_FLAG,
  })
  if (auth.response) return auth.response
  const { sessionId } = await context.params
  const result = await projects.agentSessions.retrieve(auth.orgId, sessionId, {
    signal: request.signal,
  })
  if (result.error)
    return serviceFailure(result.error, 'Agent session could not be loaded.')
  return Response.json(
    { data: result.data, error: null },
    { headers: { 'cache-control': 'private, no-store' } }
  )
}
