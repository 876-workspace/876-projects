import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

const createLabelSchema = z.strictObject({
  name: z.string().trim().min(1).max(60),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  description: z.string().trim().max(500).nullable().optional(),
  parentId: z.string().min(1).nullable().optional(),
  isGroup: z.boolean().optional(),
})

export async function GET() {
  const auth: ApiContext = await requireApiAccess({
    module: 'issues',
    permission: 'labels.view',
  })
  if (auth.response) return auth.response

  const result = await projects.labels.list(auth.orgId)
  if (result.error || !result.data)
    return apiJson(
      { error: result.error?.message ?? 'Labels could not be loaded.' },
      { status: projectsErrorStatus(result.error?.code ?? '') }
    )

  return apiJson(
    { data: result.data },
    { headers: { 'Cache-Control': 'private, no-store' } }
  )
}

export async function POST(request: NextRequest) {
  const auth: ApiContext = await requireApiAccess({
    module: 'issues',
    permission: 'labels.create',
  })
  if (auth.response) return auth.response

  const body = await request.json().catch(() => null)
  const parsed = createLabelSchema.safeParse(body)
  if (!parsed.success)
    return apiJson({ error: 'Enter a label name.' }, { status: 422 })

  const result = await projects.labels.create(auth.orgId, parsed.data)
  if (result.error) return projectsFailure(result.error)

  return apiJson({ data: result.data }, { status: 201 })
}
