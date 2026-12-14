import 'server-only'

import { customModuleFormConfigInputSchema } from '@876/projects/contracts'
import { apiJson } from '@876/projects/shared/core/api'
import { serviceFailure } from '@/app/api/_lib/reporting-api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'
type Context = { params: Promise<{ moduleId: string }> }

export async function PUT(request: Request, context: Context) {
  const auth = await requireApiAccess({
    module: 'custom-data',
    permission: 'settings.edit',
  })
  if (auth.response) return auth.response
  const body = customModuleFormConfigInputSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!body.success)
    return apiJson({ error: 'Enter valid form settings.' }, { status: 422 })
  const { moduleId } = await context.params
  const result = await projects.customModules.updateIntakeFormSettings(
    auth.orgId,
    moduleId,
    body.data
  )
  if (result.error || !result.data)
    return serviceFailure(result.error, 'The form settings could not be saved.')
  return apiJson({ data: result.data })
}
