import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { z } from 'zod'

const branchInputSchema = z.strictObject({
  repositoryId: z.string().min(1).optional(),
})

export async function POST(
  request: Request,
  context: { params: Promise<{ issueRef: string }> }
) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const body = branchInputSchema.safeParse(
    await request.json().catch(() => ({}))
  )
  if (!body.success)
    return apiJson(
      {
        data: null,
        error: {
          code: 'projects/invalid-request',
          message: 'Invalid branch parameters.',
        },
      },
      { status: 400 }
    )
  const { issueRef } = await context.params
  const result = await projects.code.createBranch(
    auth.orgId,
    decodeURIComponent(issueRef),
    body.data
  )
  if (result.error)
    return apiJson(
      { data: null, error: result.error },
      { status: projectsErrorStatus(result.error.code) }
    )
  return apiJson({ data: result.data }, { status: 201 })
}
