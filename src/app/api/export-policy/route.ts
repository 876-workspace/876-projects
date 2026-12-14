import 'server-only'

import { workspaceExportPolicyPayloadSchema } from '@876/projects/contracts'
import { apiJson } from '@876/projects/shared/core/api'
import { serviceFailure } from '@/app/api/_lib/reporting-api'
import { requireApiPermission } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

export async function PUT(request: Request) {
  const auth = await requireApiPermission('settings.edit')
  if (auth.response) return auth.response
  const parsed = workspaceExportPolicyPayloadSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success)
    return apiJson(
      { error: 'Choose a workspace export policy.' },
      { status: 422 }
    )
  const result = await projects.tenants.updateExportPolicy(
    auth.orgId,
    parsed.data.policy
  )
  if (result.error || !result.data)
    return serviceFailure(result.error, 'The export policy could not be saved.')
  return apiJson({ data: result.data })
}
