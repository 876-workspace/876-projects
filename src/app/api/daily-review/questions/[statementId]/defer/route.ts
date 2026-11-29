import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

const deferSchema = z.strictObject({
  date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
})

export async function POST(
  request: Request,
  { params }: { params: Promise<{ statementId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'documentation',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const parsed = deferSchema.safeParse(await request.json().catch(() => ({})))
  if (!parsed.success)
    return apiJson({ error: 'Invalid date.' }, { status: 422 })
  const { statementId } = await params
  const result = await projects.knowledge.dailyReview.deferQuestion(
    auth.orgId,
    statementId,
    parsed.data,
    { signal: request.signal }
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data }, { status: 201 })
}
