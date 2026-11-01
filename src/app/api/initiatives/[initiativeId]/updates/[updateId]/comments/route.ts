import 'server-only'

import { z } from 'zod'

import { projects } from '@/lib/clients/projects'
import { initiativeRoute, segment } from '../../../../_lib'

export const runtime = 'nodejs'

const schema = z.strictObject({ body: z.string().trim().min(1).max(10_000) })

export async function GET(
  request: Request,
  { params }: { params: Promise<{ initiativeId: string; updateId: string }> }
) {
  const { initiativeId, updateId } = await params
  return initiativeRoute('projects.view', null, ({ orgId }) =>
    projects.initiatives.updates.listComments(
      orgId,
      segment(initiativeId),
      segment(updateId)
    )
  )(request)
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ initiativeId: string; updateId: string }> }
) {
  const { initiativeId, updateId } = await params
  return initiativeRoute('projects.edit', schema, ({ orgId, userId }, body) =>
    projects.initiatives.updates.createComment(
      orgId,
      segment(initiativeId),
      segment(updateId),
      { ...body, authorUserId: userId }
    )
  )(request)
}
