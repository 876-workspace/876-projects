import 'server-only'

import { apiJson } from '@876/core/api'
import { z } from 'zod'

import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

type Context = { params: Promise<{ milestoneId: string }> }

const updateMilestoneSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(100).optional(),
    description: z.string().trim().nullable().optional(),
    status: z.enum(['open', 'completed', 'canceled']).optional(),
    ownerUserId: z.string().trim().min(1).nullable().optional(),
    startDate: z.number().int().nullable().optional(),
    targetDate: z.number().int().nullable().optional(),
    position: z.number().int().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one milestone field is required.',
  })

function errorStatus(code: string): 400 | 404 {
  return code === 'projects/milestone-not-found' ? 404 : 400
}

export async function GET(_request: Request, { params }: Context) {
  const auth: ApiContext = await requireApiAccess({
    module: 'milestones',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response

  const { milestoneId } = await params
  const result = await projects.milestones.retrieve(
    auth.orgId,
    decodeURIComponent(milestoneId)
  )
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}

export async function PATCH(request: Request, { params }: Context) {
  const auth: ApiContext = await requireApiAccess({
    module: 'milestones',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response

  const body = await request.json().catch(() => null)
  const parsed = updateMilestoneSchema.safeParse(body)
  if (!parsed.success)
    return apiJson(
      { error: 'Enter a valid milestone update.' },
      { status: 422 }
    )

  const { milestoneId } = await params
  const result = await projects.milestones.update(
    auth.orgId,
    decodeURIComponent(milestoneId),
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
    module: 'milestones',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response

  const { milestoneId } = await params
  const result = await projects.milestones.delete(
    auth.orgId,
    decodeURIComponent(milestoneId)
  )
  if (result.error)
    return apiJson(
      { error: result.error.message },
      { status: errorStatus(result.error.code) }
    )

  return apiJson({ data: result.data })
}
