import 'server-only'

import { apiJson } from '@876/core/api'
import { z } from 'zod'

import { resolvePortalApiAccess } from '@/lib/portal-access'
import { getPortalClient } from '@/lib/clients/portal'

export const runtime = 'nodejs'

type Context = { params: Promise<{ projectId: string; milestoneId: string }> }

const commentSchema = z.strictObject({
  body: z.string().trim().min(1).max(10000),
})

/**
 * Client-portal milestone comment. The write belongs to the portal API:
 * this handler authorizes the grant and delegates the verified write to
 * the portal client, returning only the portal serializer.
 */
export async function POST(request: Request, { params }: Context) {
  const { projectId, milestoneId } = await params
  const decodedProjectId = decodeURIComponent(projectId)
  const decodedMilestoneId = decodeURIComponent(milestoneId)

  const gate = await resolvePortalApiAccess(decodedProjectId)
  if (gate.response) return gate.response

  const parsed = commentSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success)
    return apiJson({ error: 'Enter a comment.' }, { status: 422 })

  const portal = getPortalClient(gate.access.userId)
  const result = await portal.createMilestoneComment(
    gate.access.orgId,
    decodedProjectId,
    decodedMilestoneId,
    { body: parsed.data.body }
  )
  if (result.error || !result.data) {
    const code = result.error?.code ?? ''
    if (code === 'projects/portal-forbidden')
      return apiJson(
        { error: result.error?.message ?? 'Not found.' },
        { status: 403 }
      )
    if (
      code === 'projects/client-grant-not-found' ||
      code === 'projects/milestone-not-found' ||
      code === 'projects/not-found' ||
      code.endsWith('-not-found')
    )
      return apiJson({ error: 'Not found.' }, { status: 404 })
    return apiJson(
      { error: result.error?.message ?? 'The comment could not be added.' },
      { status: 400 }
    )
  }

  return apiJson({ data: result.data }, { status: 201 })
}
