import 'server-only'

import { projects } from '@/lib/clients/projects'
import { initiativeRoute, segment } from '../../../_lib'

export const runtime = 'nodejs'

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ initiativeId: string; projectId: string }> }
) {
  const { initiativeId, projectId } = await params
  return initiativeRoute('projects.edit', null, ({ orgId }) =>
    projects.initiatives.projects.detach(
      orgId,
      segment(initiativeId),
      segment(projectId)
    )
  )(request)
}
