import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const { projectId } = await params
  const result = await projects.statusUpdates.changePreview(
    auth.orgId,
    projectId,
    { signal: request.signal }
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson(
    { data: result.data, error: null },
    {
      headers: { 'Cache-Control': 'private, no-store' },
    }
  )
}
