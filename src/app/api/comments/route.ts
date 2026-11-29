import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import type { ApiContext } from '@/types/access'

import { commentContentShape, isCommentContent } from '../_lib/comment-content.js'

export const runtime = 'nodejs'

const createCommentSchema = z
  .strictObject({
    issueRef: z.string().trim().min(1).max(120),
    ...commentContentShape(10000),
  })
  .refine(isCommentContent)

export async function POST(request: NextRequest) {
  const auth: ApiContext = await requireApiAccess({
    module: 'issues',
    permission: 'comments.create',
  })
  if (auth.response) return auth.response

  const body = await request.json().catch(() => null)
  const parsed = createCommentSchema.safeParse(body)
  if (!parsed.success)
    return apiJson({ error: 'Enter a comment.' }, { status: 422 })

  const { issueRef, ...content } = parsed.data
  const result = await projects.comments.create(auth.orgId, issueRef, {
    ...content,
    authorUserId: auth.userId,
  })
  if (result.error)
    return apiJson({ error: result.error.message }, { status: 400 })

  return apiJson({ data: result.data }, { status: 201 })
}
