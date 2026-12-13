import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { AGENTS_FLAG } from '@/lib/features'

export const runtime = 'nodejs'

type Context = { params: Promise<{ machineId: string }> }

/** Marks the machine's stuck agents ended; the API re-checks each is silent. */
export async function POST(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.manage',
    feature: AGENTS_FLAG,
  })
  if (auth.response) return auth.response
  const { machineId } = await params
  const result = await projects.delivery.machines.endStuckAgents(
    auth.orgId,
    machineId,
    { signal: request.signal }
  )
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}
