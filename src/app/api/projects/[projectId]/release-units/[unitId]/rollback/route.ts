import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

const rollbackBodySchema = z.strictObject({
  environment: z.enum(['preview', 'staging', 'production']),
  toVersion: z.string().trim().min(1).max(64).optional(),
  reason: z.string().trim().min(1).max(1000),
  withdraw: z.boolean().optional(),
})

type Context = { params: Promise<{ projectId: string; unitId: string }> }

export async function POST(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'deployments.promote',
  })
  if (auth.response) return auth.response
  const { projectId, unitId } = await params
  const parsed = rollbackBodySchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success)
    return apiJson(
      { error: 'Enter a target environment and reason for rolling back.' },
      { status: 422 }
    )
  const result = await projects.releaseUnits.rollback(
    auth.orgId,
    projectId,
    unitId,
    parsed.data
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data }, { status: 201 })
}
