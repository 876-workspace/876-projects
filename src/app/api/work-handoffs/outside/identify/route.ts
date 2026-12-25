import 'server-only'
import { identifyOutsidePullRequestSchema } from '@876/projects/contracts'
import { apiJson } from '@876/projects/shared/core/api'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { AGENTS_FLAG } from '@/lib/features'

/** Says by hand who opened an outside pull request. */
export async function POST(request: Request) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.edit',
    feature: AGENTS_FLAG,
  })
  if (auth.response) return auth.response
  const body = identifyOutsidePullRequestSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!body.success)
    return apiJson(
      { error: 'Enter an agent and a pull request.' },
      { status: 422 }
    )
  const result = await projects.delivery.workHandoffs.identifyOutside(
    auth.orgId,
    body.data,
    { signal: request.signal }
  )
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}
