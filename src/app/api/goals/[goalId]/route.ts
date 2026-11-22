import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'

import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

type Context = { params: Promise<{ goalId: string }> }

const updateGoalSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(100).optional(),
    parentGoalId: z.string().trim().min(1).nullable().optional(),
    summary: z.string().trim().min(1).max(280).nullable().optional(),
    description: z.string().trim().nullable().optional(),
    status: z.enum(['open', 'completed', 'canceled']).optional(),
    ownerUserId: z.string().trim().min(1).nullable().optional(),
    startDate: z.number().int().nullable().optional(),
    targetDate: z.number().int().nullable().optional(),
    position: z.number().int().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one goal field is required.',
  })

function errorStatus(code: string): 400 | 404 {
  return code === 'projects/goal-not-found' ? 404 : 400
}

export async function GET(_request: Request, { params }: Context) {
  const auth: ApiContext = await requireApiAccess({
    module: 'goals',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response

  const { goalId } = await params
  const result = await projects.goals.retrieve(
    auth.orgId,
    decodeURIComponent(goalId)
  )
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}

export async function PATCH(request: Request, { params }: Context) {
  const auth: ApiContext = await requireApiAccess({
    module: 'goals',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response

  const body = await request.json().catch(() => null)
  const parsed = updateGoalSchema.safeParse(body)
  if (!parsed.success)
    return apiJson(
      { error: 'Enter a valid goal update.' },
      { status: 422 }
    )

  const { goalId } = await params
  const result = await projects.goals.update(
    auth.orgId,
    decodeURIComponent(goalId),
    { ...parsed.data, actorUserId: auth.userId }
  )
  if (result.error)
    return apiJson(
      { error: result.error.message },
      { status: errorStatus(result.error.code) }
    )

  return apiJson({ data: result.data })
}

export async function DELETE(_request: Request, { params }: Context) {
  const auth: ApiContext = await requireApiAccess({
    module: 'goals',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response

  const { goalId } = await params
  const result = await projects.goals.delete(
    auth.orgId,
    decodeURIComponent(goalId)
  )
  if (result.error)
    return apiJson(
      { error: result.error.message },
      { status: errorStatus(result.error.code) }
    )

  return apiJson({ data: result.data })
}
