import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

type Context = { params: Promise<{ projectId: string; unitId: string }> }

export async function GET(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { projectId, unitId } = await params
  const rawLimit = new URL(request.url).searchParams.get('limit')
  const limit =
    rawLimit !== null && /^\d+$/.test(rawLimit)
      ? Math.min(Math.max(Number(rawLimit), 1), 100)
      : undefined
  const result = await projects.releases.whatsNew(
    auth.orgId,
    projectId,
    unitId,
    limit !== undefined ? { limit } : {}
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}
