import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

type Context = { params: Promise<{ projectId: string; unitId: string }> }

export async function GET(_request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { projectId, unitId } = await params
  const result = await projects.releaseUnits.retrieve(
    auth.orgId,
    projectId,
    unitId
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}
