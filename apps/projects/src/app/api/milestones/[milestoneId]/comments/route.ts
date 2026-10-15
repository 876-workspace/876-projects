import 'server-only'

import { apiJson } from '@876/core/api'
import { z } from 'zod'

import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

type Context = { params: Promise<{ milestoneId: string }> }
const commentSchema = z.strictObject({
  body: z.string().trim().min(1).max(10_000),
})

export async function POST(request: Request, { params }: Context) {
  const auth: ApiContext = await requireApiAccess({
    module: 'milestones',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const parsed = commentSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success)
    return apiJson({ error: 'Enter a comment.' }, { status: 422 })
  const { milestoneId } = await params
  const result = await projects.milestones.comments.create(
    auth.orgId,
    decodeURIComponent(milestoneId),
    { body: parsed.data.body, authorUserId: auth.userId }
  )
  if (result.error)
    return apiJson({ error: result.error.message }, { status: 400 })
  return apiJson({ data: result.data }, { status: 201 })
}
