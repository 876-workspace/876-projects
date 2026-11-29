import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'

import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import type { ApiContext } from '@/types/access'

import {
  commentContentShape,
  isCommentContent,
} from '@/app/api/_lib/comment-content'

export const runtime = 'nodejs'

type Context = { params: Promise<{ projectId: string; discussionId: string }> }

const replySchema = z
  .strictObject({
    ...commentContentShape(20000),
    requestId: z.string().uuid().optional(),
  })
  .refine(isCommentContent)

function errorStatus(code: string): 400 | 403 | 404 {
  if (code === 'projects/discussion-not-found') return 404
  if (code === 'projects/discussion-locked') return 403
  return 400
}

export async function POST(request: Request, { params }: Context) {
  const auth: ApiContext = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response

  const parsed = replySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success)
    return apiJson({ error: 'Enter a reply.' }, { status: 422 })

  const { projectId, discussionId } = await params
  const result = await projects.discussions.createPost(
    auth.orgId,
    decodeURIComponent(projectId),
    decodeURIComponent(discussionId),
    { ...parsed.data, authorUserId: auth.userId }
  )
  if (result.error || !result.data)
    return apiJson(
      { error: result.error?.message ?? 'The reply could not be posted.' },
      { status: errorStatus(result.error?.code ?? '') }
    )

  return apiJson({ data: result.data }, { status: 201 })
}

export async function GET(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { projectId, discussionId } = await params
  const cursor =
    new URL(request.url).searchParams.get('startingAfter') ?? undefined
  const result = await projects.discussions.listPosts(
    auth.orgId,
    projectId,
    discussionId,
    { limit: 25, startingAfter: cursor }
  )
  if (result.error)
    return apiJson({ error: 'Replies could not be loaded.' }, { status: 400 })
  return apiJson({ data: result.data })
}
