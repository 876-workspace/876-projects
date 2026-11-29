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
  const unreleasedParam = new URL(request.url).searchParams.get('unreleased')
  const unreleased =
    unreleasedParam === 'true'
      ? true
      : unreleasedParam === 'false'
        ? false
        : undefined
  const result = await projects.changeEntries.list(
    auth.orgId,
    projectId,
    unitId,
    unreleased === undefined ? {} : { unreleased }
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}
