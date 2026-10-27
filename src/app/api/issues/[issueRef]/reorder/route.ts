import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

type Context = { params: Promise<{ issueRef: string }> }

const bodySchema = z
  .strictObject({
    beforeIssueRef: z.string().trim().min(1).optional(),
    afterIssueRef: z.string().trim().min(1).optional(),
  })
  .refine((body) => Boolean(body.beforeIssueRef || body.afterIssueRef), {
    message: 'Choose at least one neighbouring issue.',
  })

export async function POST(request: NextRequest, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'issues',
    permission: 'issues.edit',
  })
  if (auth.response) return auth.response

  const parsed = bodySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success)
    return apiJson(
      { error: 'Choose where this issue should sit in the list.' },
      { status: 422 }
    )

  const { issueRef } = await params
  const result = await projects.issues.reorder(
    auth.orgId,
    decodeURIComponent(issueRef),
    parsed.data
  )
  if (result.error || !result.data)
    return apiJson(
      {
        error:
          result.error?.message ??
          'The issue could not be moved to that position.',
      },
      {
        status: projectsErrorStatus(result.error?.code ?? ''),
        code: result.error?.code,
      }
    )

  return apiJson({ data: result.data })
}
