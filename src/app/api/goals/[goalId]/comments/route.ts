import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'

import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

type Context = { params: Promise<{ goalId: string }> }
const commentSchema = z.strictObject({
  body: z.string().trim().min(1).max(10_000),
})

export async function POST(request: Request, { params }: Context) {
  const auth: ApiContext = await requireApiAccess({
    module: 'goals',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const parsed = commentSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success)
    return apiJson({ error: 'Enter a comment.' }, { status: 422 })
  const { goalId } = await params
  const result = await projects.goals.comments.create(
    auth.orgId,
    decodeURIComponent(goalId),
    { body: parsed.data.body, authorUserId: auth.userId }
  )
  if (result.error)
    return apiJson({ error: result.error.message }, { status: 400 })
  return apiJson({ data: result.data }, { status: 201 })
}
