import type { NextRequest } from 'next/server'

import { getProjectsApiContext } from '@/lib/auth/api-context'
import { requireMembersInviteAccess } from '@/lib/auth/app-access'
import { getWorkspace } from '@/lib/clients/workspace'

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
  if (code.includes('unavailable')) return 503
  return 502
}

export async function DELETE(
  _request: NextRequest,
  route: { params: Promise<{ inviteId: string }> }
) {
  const context = await getProjectsApiContext()
  if (!context) return unauthorized()
  const guard = await requireMembersInviteAccess(context.orgId)
  if (guard.response) return guard.response

  const { inviteId } = await route.params
  const workspace = await getWorkspace()
  const result = await workspace.invites.revoke(context.orgId, inviteId)
  return Response.json(result, {
    status: result.error ? statusForError(result.error.code) : 200,
  })
}
