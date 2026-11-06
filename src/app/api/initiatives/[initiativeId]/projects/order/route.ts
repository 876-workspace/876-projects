import 'server-only'

import { z } from 'zod'

import { projects } from '@/lib/clients/projects'
import { initiativeRoute, segment } from '../../../_lib'

export const runtime = 'nodejs'

const schema = z.strictObject({
  projectIds: z.array(z.string().min(1)).max(500),
})

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ initiativeId: string }> }
) {
  const { initiativeId } = await params
  return initiativeRoute('projects.edit', schema, ({ orgId }, body) =>
    projects.initiatives.projects.reorder(
      orgId,
      segment(initiativeId),
      body.projectIds
    )
  )(request)
}
