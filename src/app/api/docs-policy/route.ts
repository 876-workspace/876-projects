import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { docsOrganizationPolicyInputSchema } from '@876/projects/contracts'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

/** Saves the organization's documentation defaults and floor (D08). */
export async function PUT(request: Request) {
  const auth = await requireApiAccess({
    module: 'documentation',
    permission: 'settings.edit',
  })
  if (auth.response) return auth.response
  const input = docsOrganizationPolicyInputSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!input.success)
    return apiJson(
      { error: 'Choose valid documentation settings.' },
      { status: 422 }
    )
  const result = await projects.docs.policy.updateOrganization(
    auth.orgId,
    input.data
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}
