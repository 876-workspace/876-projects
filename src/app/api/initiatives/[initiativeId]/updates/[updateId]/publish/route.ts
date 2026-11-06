import 'server-only'

import { projects } from '@/lib/clients/projects'
import { initiativeRoute, segment } from '../../../../_lib'

export const runtime = 'nodejs'

export async function POST(
  request: Request,
  { params }: { params: Promise<{ initiativeId: string; updateId: string }> }
) {
  const { initiativeId, updateId } = await params
  return initiativeRoute('projects.edit', null, ({ orgId }) =>
    projects.initiatives.updates.publish(
      orgId,
      segment(initiativeId),
      segment(updateId)
    )
  )(request)
}
