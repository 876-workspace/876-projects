import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

const commentSchema = z.strictObject({
  body: z.string().trim().min(1).max(20000),
  requestId: z.string().min(1).max(200).optional(),
})
type Context = { params: Promise<{ projectId: string; updateId: string }> }

export async function GET(_request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { projectId, updateId } = await params
  const result = await projects.statusUpdates.listComments(
    auth.orgId,
    projectId,
    updateId
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}

export async function POST(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const { projectId, updateId } = await params
  const input = commentSchema.safeParse(await request.json().catch(() => null))
  if (!input.success)
    return apiJson({ error: 'Write a comment.' }, { status: 422 })
  const result = await projects.statusUpdates.createComment(
    auth.orgId,
    projectId,
    updateId,
    {
      ...input.data,
      authorUserId: auth.userId,
    }
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data }, { status: 201 })
}
