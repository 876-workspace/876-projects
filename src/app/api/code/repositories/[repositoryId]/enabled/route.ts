import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { z } from 'zod'

const bodySchema = z.strictObject({ enabled: z.boolean() })

export async function POST(
  request: Request,
  context: { params: Promise<{ repositoryId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'integrations',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const parsed = bodySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success)
    return apiJson(
      {
        data: null,
        error: {
          code: 'projects/invalid-request',
          message: 'Provide enabled boolean.',
        },
      },
      { status: 400 }
    )
  const { repositoryId } = await context.params
  const result = await projects.code.setRepositoryEnabled(
    auth.orgId,
    decodeURIComponent(repositoryId),
    parsed.data.enabled
  )
  if (result.error)
    return apiJson(
      { data: null, error: result.error },
      { status: projectsErrorStatus(result.error.code) }
    )
  return apiJson({ data: result.data })
}
