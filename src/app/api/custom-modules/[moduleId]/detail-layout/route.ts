import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { updateCustomRecordDetailLayoutSchema } from '@876/projects/contracts'
import { serviceFailure } from '@/app/api/_lib/reporting-api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ moduleId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'custom-data',
    permission: 'settings.edit',
  })
  if (auth.response) return auth.response
  const parsed = updateCustomRecordDetailLayoutSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success)
    return apiJson({ error: 'Enter a valid record layout.' }, { status: 422 })
  const { moduleId } = await params
  const result = await projects.customModules.updateRecordDetailLayout(
    auth.orgId,
    moduleId,
    parsed.data
  )
  if (result.error || !result.data)
    return serviceFailure(
      result.error,
      'The record detail layout could not be saved.'
    )
  return apiJson({ data: result.data })
}
