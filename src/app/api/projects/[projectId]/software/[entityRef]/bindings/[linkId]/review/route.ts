import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { softwareBindingReviewInputSchema } from '@876/projects/contracts'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

export async function POST(
  request: Request,
  {
    params,
  }: {
    params: Promise<{ projectId: string; entityRef: string; linkId: string }>
  }
) {
  const auth = await requireApiAccess({
    module: 'documentation',
    permission: 'docs.maintain',
  })
  if (auth.response) return auth.response
  const parsed = softwareBindingReviewInputSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success || parsed.data.userId)
    return apiJson({ error: 'Enter a valid source review.' }, { status: 422 })
  const { projectId, entityRef, linkId } = await params
  const result = await projects.software.reviewBinding(
    auth.orgId,
    projectId,
    entityRef,
    linkId,
    { ...parsed.data, userId: auth.userId },
    { signal: request.signal }
  )
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
  })
}
