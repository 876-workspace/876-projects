import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { AGENTS_FLAG } from '@/lib/features'

type Context = { params: Promise<{ handoffId: string }> }

/** Releases the unfinished Briefs. The cloud agent itself is not stopped. */
export async function POST(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.manage',
    feature: AGENTS_FLAG,
  })
  if (auth.response) return auth.response
  const { handoffId } = await params
  const result = await projects.delivery.workHandoffs.close(
    auth.orgId,
    handoffId,
    { signal: request.signal }
  )
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}
