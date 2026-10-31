import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAccess({
    module: 'integrations',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const { id } = await context.params
  const result = await projects.code.deleteUserLink(
    auth.orgId,
    decodeURIComponent(id)
  )
  if (result.error)
    return apiJson(
      { data: null, error: result.error },
      { status: projectsErrorStatus(result.error.code) }
    )
  return apiJson({ data: result.data })
}
