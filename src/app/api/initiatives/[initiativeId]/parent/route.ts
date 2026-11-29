import 'server-only'

import { z } from 'zod'

import { projects } from '@/lib/clients/projects'
import { initiativeRoute, segment } from '../../_lib'

export const runtime = 'nodejs'

const schema = z.strictObject({
  parentInitiativeId: z.string().min(1).nullable(),
})

export async function POST(
  request: Request,
  { params }: { params: Promise<{ initiativeId: string }> }
) {
  const { initiativeId } = await params
  return initiativeRoute('projects.edit', schema, ({ orgId }, body) =>
    projects.initiatives.reparent(
      orgId,
      segment(initiativeId),
      body.parentInitiativeId
    )
  )(request)
}
