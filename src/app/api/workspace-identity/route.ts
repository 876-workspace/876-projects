import 'server-only'

import { workspaceIdentitySchema } from '@876/projects/contracts'
import { apiJson } from '@876/projects/shared/core/api'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiPermission } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

export async function PUT(request: Request) {
  const access = await requireApiPermission('settings.edit')
  if (access.response) return access.response
  const parsed = workspaceIdentitySchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success)
    return apiJson(
      { error: 'Enter a valid name, icon and URL key.' },
      { status: 422 }
    )
  const result = await projects.tenants.updateWorkspaceIdentity(
    access.orgId,
    parsed.data
  )
  if (result.error)
    return apiJson(
      { error: result.error.message },
      {
        status: projectsErrorStatus(result.error.code),
        code: result.error.code,
      }
    )
  return apiJson({ data: result.data })
}
