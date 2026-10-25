import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { softwareReviewInputSchema } from '@876/projects/contracts'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string; entityRef: string }> }
) {
  const auth = await requireApiAccess({
    module: 'documentation',
    permission: 'docs.maintain',
  })
  if (auth.response) return auth.response
  const parsed = softwareReviewInputSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success)
    return apiJson({ error: 'Enter a valid software review.' }, { status: 422 })
  const { projectId, entityRef } = await params
  const result = await projects.software.review(
    auth.orgId,
    projectId,
    entityRef,
    parsed.data,
    { signal: request.signal }
  )
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
  })
}
