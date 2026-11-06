import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import {
  planFeedbackCreateSchema,
  planFeedbackQuerySchema,
} from '@876/projects/contracts'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

export const runtime = 'nodejs'

type Context = {
  params: Promise<{ projectId: string; planId: string }>
}

export async function GET(request: Request, context: Context) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response

  const { searchParams } = new URL(request.url)
  const revisionId = searchParams.get('revisionId') ?? undefined
  const parsed = planFeedbackQuerySchema.safeParse({ revisionId })
  if (!parsed.success) {
    return apiJson({ error: 'Invalid feedback query.' }, { status: 422 })
  }

  const { projectId, planId } = await context.params
  const result = await projects.plans.feedback.list(
    auth.orgId,
    decodeURIComponent(projectId),
    decodeURIComponent(planId),
    {
      revisionId: parsed.data.revisionId,
      signal: request.signal,
    }
  )

  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}

export async function POST(request: Request, context: Context) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response

  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null
  const parsed = planFeedbackCreateSchema.safeParse(body)
  if (
    !parsed.success ||
    parsed.data.authorUserId ||
    (body && typeof body === 'object' && 'authorUserId' in body)
  ) {
    return apiJson({ error: 'Enter valid plan feedback.' }, { status: 422 })
  }

  const { projectId, planId } = await context.params
  const result = await projects.plans.feedback.create(
    auth.orgId,
    decodeURIComponent(projectId),
    decodeURIComponent(planId),
    {
      ...parsed.data,
      authorUserId: auth.userId,
    }
  )

  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 201,
  })
}
