import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string; pageId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'documentation',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { projectId, pageId } = await params
  const result = await projects.docs.recordPageRead(
    auth.orgId,
    projectId,
    pageId,
    { signal: request.signal }
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data }, { status: 201 })
}
