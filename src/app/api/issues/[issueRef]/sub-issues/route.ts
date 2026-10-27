import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

type Context = { params: Promise<{ issueRef: string }> }
const bodySchema = z.strictObject({
  titles: z.array(z.string().trim().min(1).max(300)).min(1).max(50),
})

export async function POST(request: NextRequest, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'issues',
    permission: 'issues.create',
  })
  if (auth.response) return auth.response
  const parsed = bodySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success)
    return apiJson({ error: 'Enter 1–50 sub-issue titles.' }, { status: 422 })
  const { issueRef } = await params
  const result = await projects.issues.createSubIssues(
    auth.orgId,
    decodeURIComponent(issueRef),
    parsed.data
  )
  if (result.error || !result.data)
    return apiJson(
      {
        error: result.error?.message ?? 'The sub-issues could not be created.',
      },
      {
        status: projectsErrorStatus(result.error?.code ?? ''),
        code: result.error?.code,
      }
    )
  return apiJson({ data: result.data }, { status: 201 })
}
