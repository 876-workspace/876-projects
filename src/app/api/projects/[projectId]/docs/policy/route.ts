import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { docsProjectPolicyInputSchema } from '@876/projects/contracts'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

/**
 * Saves a project's documentation settings. The service refuses values below
 * the organization floor with a message naming it (D08).
 */
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'documentation',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const { projectId } = await params
  const input = docsProjectPolicyInputSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!input.success)
    return apiJson(
      { error: 'Choose valid documentation settings.' },
      { status: 422 }
    )
  const result = await projects.docs.policy.update(
    auth.orgId,
    projectId,
    input.data
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}
