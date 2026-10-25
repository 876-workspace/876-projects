import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { manualProjectIdentitySchema } from '@876/projects/project-identity'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

const bodySchema = z
  .strictObject({
    identity: manualProjectIdentitySchema.nullable().optional(),
    refreshIdentity: z.literal(true).optional(),
  })
  .refine((body) => Object.keys(body).length > 0)

export async function PATCH(
  request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const { projectId } = await context.params
  const body = bodySchema.safeParse(await request.json().catch(() => null))
  if (!body.success)
    return apiJson(
      { error: 'Choose a valid project identity.' },
      { status: 422 }
    )
  const result = await projects.projects.update(
    auth.orgId,
    projectId,
    body.data
  )
  if (result.error)
    return apiJson({ error: result.error.message }, { status: 400 })
  return apiJson({ data: result.data })
}
