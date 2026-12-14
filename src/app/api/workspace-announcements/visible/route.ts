import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiPermission } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export async function GET() {
  const auth = await requireApiPermission('projects.view')
  if (auth.response) return auth.response
  const result = await projects.workspaceAnnouncements.listVisible(auth.orgId)
  if (result.error) return projectsFailure(result.error)
  return apiJson(
    { data: result.data },
    { headers: { 'Cache-Control': 'private, no-store' } }
  )
}
