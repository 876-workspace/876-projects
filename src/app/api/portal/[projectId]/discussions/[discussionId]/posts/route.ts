import { loadMemberLabels } from '@/features/projects/member-labels'
import { portalReplyRows } from '@/features/portal/post-pages'
import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'

import { resolvePortalApiAccess } from '@/lib/portal-access'
import { getPortalClient } from '@/lib/clients/portal'

export const runtime = 'nodejs'

type Context = { params: Promise<{ projectId: string; discussionId: string }> }

const replySchema = z.strictObject({
  requestId: z.string().uuid().optional(),
  body: z.string().trim().min(1).max(20000),
})

/**
 * Client-portal discussion reply. The write belongs to the portal API:
 * this handler authorizes the grant and delegates the verified write to
 * the portal client, returning only the portal serializer.
 */
export async function POST(request: Request, { params }: Context) {
  const { projectId, discussionId } = await params
  const decodedProjectId = decodeURIComponent(projectId)
  const decodedDiscussionId = decodeURIComponent(discussionId)

  const gate = await resolvePortalApiAccess(decodedProjectId)
  if (gate.response) return gate.response

  const parsed = replySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success)
    return apiJson({ error: 'Enter a reply.' }, { status: 422 })

  const portal = getPortalClient(gate.access.userId)
  const result = await portal.createDiscussionPost(
    gate.access.orgId,
    decodedProjectId,
    decodedDiscussionId,
    parsed.data
  )
  if (result.error || !result.data) {
    const code = result.error?.code ?? ''
    if (code === 'projects/discussion-locked')
      return apiJson(
        {
          error:
            result.error?.message ?? 'Replies are turned off for this post.',
        },
        { status: 409 }
      )
    if (code === 'projects/portal-forbidden')
      return apiJson(
        { error: result.error?.message ?? 'Not found.' },
        { status: 403 }
      )
    if (
      code === 'projects/client-grant-not-found' ||
      code === 'projects/discussion-not-found' ||
      code === 'projects/not-found' ||
      code.endsWith('-not-found')
    )
      return apiJson({ error: 'Not found.' }, { status: 404 })
    return apiJson(
      { error: result.error?.message ?? 'The reply could not be posted.' },
      { status: 400 }
    )
  }

  return apiJson({ data: result.data }, { status: 201 })
}

export async function GET(request: Request, { params }: Context) {
  const { projectId, discussionId } = await params
  const gate = await resolvePortalApiAccess(projectId)
  if (gate.response) return gate.response
  const query = z
    .object({ startingAfter: z.string().trim().min(1).optional() })
    .safeParse(Object.fromEntries(new URL(request.url).searchParams))
  if (!query.success)
    return apiJson({ error: 'Enter a valid cursor.' }, { status: 422 })
  const result = await getPortalClient(gate.access.userId).retrieveDiscussion(
    gate.access.orgId,
    projectId,
    discussionId,
    query.data
  )
  if (result.error || !result.data)
    return apiJson(
      { error: 'Replies could not be loaded.' },
      { status: result.error?.code === 'projects/portal-forbidden' ? 403 : 404 }
    )
  const members = await loadMemberLabels(gate.access.orgId)
  return apiJson({
    data: {
      items: portalReplyRows(result.data.posts, members.labels),
      hasMore: result.data.repliesHasMore ?? false,
    },
  })
}
