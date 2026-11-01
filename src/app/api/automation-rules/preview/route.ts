import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

const previewInputSchema = z.strictObject({
  trigger: z.string().min(1),
  projectId: z.string().trim().min(1).nullable().optional(),
  teamId: z.string().trim().min(1).nullable().optional(),
  repositoryId: z.string().trim().min(1).nullable().optional(),
  targetBranch: z.string().min(1).max(255).nullable().optional(),
  sourceBranch: z.string().min(1).max(255).nullable().optional(),
  draft: z.boolean().nullable().optional(),
})

export async function POST(request: NextRequest) {
  const auth: ApiContext = await requireApiAccess({
    module: 'automation',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response

  const body = await request.json().catch(() => null)
  const parsed = previewInputSchema.safeParse(body)
  if (!parsed.success)
    return apiJson(
      {
        data: null,
        error: {
          code: 'projects/invalid-request',
          message: 'Provide a valid preview event payload.',
        },
      },
      { status: 400 }
    )

  const result = await projects.automationRules.preview(
    auth.orgId,
    parsed.data as Parameters<typeof projects.automationRules.preview>[1]
  )
  if (result.error || !result.data)
    return apiJson(
      {
        data: null,
        error: {
          code: result.error?.code ?? 'projects/automation-preview-failed',
          message: result.error?.message ?? 'Automation preview failed.',
        },
      },
      { status: 400 }
    )

  return apiJson({ data: result.data })
}
