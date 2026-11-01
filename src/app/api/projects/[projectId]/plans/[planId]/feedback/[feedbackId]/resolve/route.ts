import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { planFeedbackResolveSchema } from '@876/projects/contracts'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

export const runtime = 'nodejs'

type Context = {
  params: Promise<{ projectId: string; planId: string; feedbackId: string }>
}

export async function POST(request: Request, context: Context) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response

  const body = await request.json().catch(() => null)
  const parsed = planFeedbackResolveSchema.safeParse(body)
  if (!parsed.success) {
    return apiJson(
      { error: 'Enter valid feedback resolve data.' },
      { status: 422 }
    )
  }

  const { projectId, feedbackId } = await context.params
  const result = await projects.plans.feedback.resolve(
    auth.orgId,
    decodeURIComponent(projectId),
    decodeURIComponent(feedbackId),
    parsed.data
  )

  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
  })
}
