import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { softwareExampleInputSchema } from '@876/projects/contracts'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'documentation',
    permission: 'docs.maintain',
  })
  if (auth.response) return auth.response
  const parsed = softwareExampleInputSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success)
    return apiJson(
      { error: 'Enter a starting point, an action and an expected result.' },
      { status: 422 }
    )
  const { projectId } = await params
  const result = await projects.knowledge.examples.create(
    auth.orgId,
    projectId,
    parsed.data,
    { signal: request.signal }
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data }, { status: 201 })
}
