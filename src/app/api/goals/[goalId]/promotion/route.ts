import 'server-only'
import {
  promotionPlanInputSchema,
  type PromotionReceipt,
} from '@876/projects/contracts'
import { apiJson } from '@876/projects/shared/core/api'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

type Context = { params: Promise<{ goalId: string }> }

function respond(result: {
  data?: PromotionReceipt | null
  error?: { code: string; message: string } | null
}) {
  if (!result.data)
    return apiJson(
      {
        error: result.error?.message ?? 'The promotion could not be completed.',
      },
      { status: projectsErrorStatus(result.error?.code ?? '') }
    )
  return apiJson({ data: result.data })
}

export async function POST(request: Request, context: Context) {
  const auth = await requireApiAccess({
    module: 'goals',
    permission: 'projects.create',
  })
  if (auth.response) return auth.response
  const { goalId } = await context.params
  const input = promotionPlanInputSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!input.success)
    return apiJson(
      { error: 'Review the project key, dates and selected Issues.' },
      { status: 422 }
    )
  return respond(
    await projects.projects.promoteMilestone(auth.orgId, goalId, input.data)
  )
}

export async function PATCH(_request: Request, context: Context) {
  const auth = await requireApiAccess({
    module: 'goals',
    permission: 'projects.create',
  })
  if (auth.response) return auth.response
  const { goalId } = await context.params
  return respond(
    await projects.projects.retryMilestonePromotion(auth.orgId, goalId)
  )
}
