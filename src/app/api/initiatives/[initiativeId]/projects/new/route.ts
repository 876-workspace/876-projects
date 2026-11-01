import 'server-only'

import { z } from 'zod'

import { projects } from '@/lib/clients/projects'
import { initiativeRoute, segment } from '../../../_lib'

export const runtime = 'nodejs'

const schema = z.strictObject({
  name: z.string().trim().min(1).max(200),
  key: z.string().trim().min(1).max(10).optional(),
  leadTeamId: z.string().min(1).optional(),
})

export async function POST(
  request: Request,
  { params }: { params: Promise<{ initiativeId: string }> }
) {
  const { initiativeId } = await params
  return initiativeRoute('projects.edit', schema, ({ orgId }, body) =>
    projects.initiatives.projects.create(orgId, segment(initiativeId), body)
  )(request)
}
