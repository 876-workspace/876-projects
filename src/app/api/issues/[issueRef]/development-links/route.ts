import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { z } from 'zod'

const createSchema = z.strictObject({
  kind: z.enum(['branch', 'pull-request', 'commit', 'deploy']),
  url: z.string().url(),
  label: z.string().optional(),
  externalId: z.string().optional(),
  repositoryId: z.string().optional(),
})

export async function POST(
  request: Request,
  context: { params: Promise<{ issueRef: string }> }
) {
  const auth = await requireApiAccess({
    module: 'issues',
    permission: 'issues.edit',
  })
  if (auth.response) return auth.response
  const parsed = createSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success)
    return apiJson(
      {
        data: null,
        error: {
          code: 'projects/invalid-request',
          message: 'Provide valid kind and url.',
        },
      },
      { status: 400 }
    )
  const { issueRef } = await context.params
  const result = await projects.developmentLinks.create(
    auth.orgId,
    decodeURIComponent(issueRef),
    parsed.data
  )
  if (result.error)
    return apiJson(
      { data: null, error: result.error },
      { status: projectsErrorStatus(result.error.code) }
    )
  return apiJson({ data: result.data }, { status: 201 })
}
