import type { NextRequest } from 'next/server'

import { getProjectsApiContext } from '@/lib/auth/api-context'
import { requireMembersInviteAccess } from '@/lib/auth/app-access'
import { getWorkspace } from '@/lib/clients/workspace'

import { resolveInviteUrl } from '../../_helpers.js'

function unauthorized() {
  return Response.json(
    {
      data: null,
      error: { code: 'projects/unauthorized', message: 'Unauthorized.' },
    },
    { status: 401 }
  )
}

function statusForError(code: string | undefined): number {
  if (!code) return 502
  if (code.includes('forbidden')) return 403
  if (code.includes('not-found')) return 404
  if (code.includes('conflict')) return 409
  if (code.includes('unavailable')) return 503
  return 502
}

/**
 * Re-issues a pending invitation by revoking the previous token and creating a
 * fresh 7-day invite for the same email and role.
 */
export async function POST(
  request: NextRequest,
  route: { params: Promise<{ inviteId: string }> }
) {
  const context = await getProjectsApiContext()
  if (!context) return unauthorized()
  const guard = await requireMembersInviteAccess(context.orgId)
  if (guard.response) return guard.response

  const { inviteId } = await route.params
  const workspace = await getWorkspace()
  const listResult = await workspace.invites.list(context.orgId)
  if (listResult.error || !listResult.data) {
    return Response.json(listResult, {
      status: statusForError(listResult.error?.code),
    })
  }
  const existing = listResult.data.data.find(
    (invite) => invite.id === inviteId && invite.status === 'pending'
  )
  if (!existing) {
    return Response.json(
      {
        data: null,
        error: {
          code: 'invite/not-found',
          message: 'No pending invitation was found.',
        },
      },
      { status: 404 }
    )
  }

  const revoked = await workspace.invites.revoke(context.orgId, inviteId)
  if (revoked.error) {
    return Response.json(revoked, {
      status: statusForError(revoked.error.code),
    })
  }

  const recreated = await workspace.invites.create(context.orgId, {
    email: existing.email,
    role: existing.role,
    ...(existing.source_app_id
      ? { source_app_id: existing.source_app_id }
      : { source_app_slug: '876-projects' }),
  })
  if (recreated.error || !recreated.data) {
    return Response.json(recreated, {
      status: statusForError(recreated.error?.code),
    })
  }

  return Response.json(
    {
      data: {
        ...recreated.data,
        url: resolveInviteUrl(recreated.data, request.nextUrl.origin),
      },
      error: null,
    },
    { status: 201 }
  )
}
