import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'

import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

const goalStatusSchema = z.enum(['open', 'completed', 'canceled'])
const createGoalSchema = z.strictObject({
  projectId: z.string().trim().min(1),
  parentGoalId: z.string().trim().min(1).nullable().optional(),
  key: z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/),
  name: z.string().trim().min(1).max(100),
  summary: z.string().trim().min(1).max(280).nullable().optional(),
  description: z.string().trim().nullable().optional(),
  status: goalStatusSchema.optional(),
  ownerUserId: z.string().trim().min(1).nullable().optional(),
  teamId: z.string().trim().min(1).nullable().optional(),
  startDate: z.number().int().nullable().optional(),
  targetDate: z.number().int().nullable().optional(),
  position: z.number().int().optional(),
})

export async function POST(request: Request) {
  const auth: ApiContext = await requireApiAccess({
    module: 'goals',
    permission: 'projects.create',
  })
  if (auth.response) return auth.response

  const body = await request.json().catch(() => null)
  const parsed = createGoalSchema.safeParse(body)
  if (!parsed.success)
    return apiJson({ error: 'Enter valid goal details.' }, { status: 422 })

  const result = await projects.goals.create(auth.orgId, {
    ...parsed.data,
    actorUserId: auth.userId,
  })
  if (result.error)
    return apiJson({ error: result.error.message }, { status: 400 })

  return apiJson({ data: result.data }, { status: 201 })
}

export async function GET(request: Request) {
  const auth: ApiContext = await requireApiAccess({
    module: 'goals',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const projectId = z
    .string()
    .trim()
    .min(1)
    .max(160)
    .safeParse(new URL(request.url).searchParams.get('projectId'))
  if (!projectId.success)
    return apiJson({ error: 'Choose a project.' }, { status: 422 })

  const result = await projects.goals.list(auth.orgId, projectId.data, {
    status: 'open',
  })
  if (result.error)
    return apiJson(
      { error: result.error.message },
      { status: projectsErrorStatus(result.error.code) }
    )
  return apiJson({
    data: result.data.data.map(({ id, name }) => ({ id, name })),
  })
}
