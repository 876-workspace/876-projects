import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'
const bodySchema = z.strictObject({
  harness: z.string().trim().min(1).max(100).optional(),
  model: z.string().trim().min(1).max(200).optional(),
  effort: z.string().trim().min(1).max(50).optional(),
})

/** Retry an ended worker on the machine it first used, optionally on another model. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ executionId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'issues.edit',
  })
  if (auth.response) return auth.response
  const { executionId } = await params
  const parsed = bodySchema.safeParse(await request.json().catch(() => ({})))
  if (!parsed.success)
    return apiJson(
      {
        data: null,
        error: {
          code: 'projects/invalid-request',
          message: 'Choose a harness, model and effort the app knows.',
        },
      },
      { status: 422 }
    )
  const result = await projects.delivery.daemonCommands.relaunchExecution(
    auth.orgId,
    executionId,
    { ...parsed.data, actorUserId: auth.userId }
  )
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
  })
}
