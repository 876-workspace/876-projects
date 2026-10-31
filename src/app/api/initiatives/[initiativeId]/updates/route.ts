import 'server-only'

import { z } from 'zod'

import { projects } from '@/lib/clients/projects'
import { initiativeRoute, segment } from '../../_lib'

export const runtime = 'nodejs'

/** Only a person-authored Update: agents draft through MCP, never this route. */
const schema = z.strictObject({
  health: z.enum(['on-track', 'at-risk', 'off-track']),
  body: z.string().max(20_000).optional(),
})

export async function POST(
  request: Request,
  { params }: { params: Promise<{ initiativeId: string }> }
) {
  const { initiativeId } = await params
  return initiativeRoute('projects.edit', schema, ({ orgId, userId }, body) =>
    projects.initiatives.updates.create(orgId, segment(initiativeId), {
      ...body,
      source: 'manual',
      authorUserId: userId,
    })
  )(request)
}
