import 'server-only'

import { publicSharingPolicySchema } from '@876/projects/contracts'
import { apiJson } from '@876/projects/shared/core/api'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiPermission } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

export async function PUT(request: Request) {
  const auth = await requireApiPermission('settings.edit')
  if (auth.response) return auth.response
  const parsed = publicSharingPolicySchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success)
    return apiJson(
      { error: 'Choose a publishing policy and valid Team exceptions.' },
      { status: 422 }
    )
  const result = await projects.tenants.updatePublicSharingPolicy(
    auth.orgId,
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
