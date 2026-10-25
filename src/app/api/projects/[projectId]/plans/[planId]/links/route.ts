import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { planLinksSchema } from '@876/projects/contracts'
import { z } from 'zod'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ projectId: string; planId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const parsed = z
    .strictObject({ associations: planLinksSchema })
    .safeParse(await request.json().catch(() => null))
  if (!parsed.success)
    return apiJson({ error: 'Choose valid document links.' }, { status: 422 })
  const { projectId, planId } = await params
  const result = await projects.plans.linksUpdate(
    auth.orgId,
    projectId,
    planId,
    parsed.data.associations,
    { authorUserId: auth.userId }
  )
  return apiJson(result, { status: result.error ? 400 : 200 })
}
