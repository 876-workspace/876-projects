import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { getProjectsApiContext } from '@/lib/auth/api-context'
import { requireMembersManageAccess } from '@/lib/auth/app-access'
import { getWorkspace } from '@/lib/clients/workspace'

const updateMemberSchema = z.object({
  role: z.enum(['admin', 'member', 'guest']),
})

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
  if (code.includes('forbidden') || code.includes('super-admin')) return 403
  if (code.includes('not-found')) return 404
  if (
    code.includes('invalid') ||
    code.includes('validation') ||
    code.startsWith('role/')
  )
    return 400
  if (code.includes('unavailable')) return 503
  return 502
}

export async function PATCH(
  request: NextRequest,
  route: { params: Promise<{ membershipId: string }> }
) {
  const context = await getProjectsApiContext()
  if (!context) return unauthorized()
  const guard = await requireMembersManageAccess(context.orgId)
  if (guard.response) return guard.response

  const { membershipId } = await route.params
  if (membershipId === guard.viewer.membershipId) {
    return Response.json(
      {
        data: null,
        error: {
          code: 'auth/forbidden',
          message: 'You cannot change your own organization role.',
        },
      },
      { status: 403 }
    )
  }

  const rawBody = await request.json().catch(() => null)
  const parsed = updateMemberSchema.safeParse(rawBody)
  if (!parsed.success) {
    return Response.json(
      {
        data: null,
        error: {
          code: 'projects/invalid-request',
          message: 'Choose admin, member, or guest.',
        },
      },
      { status: 400 }
    )
  }

  const workspace = await getWorkspace()
  const result = await workspace.members.update(context.orgId, membershipId, {
    role: parsed.data.role,
  })
  return Response.json(result, {
    status: result.error ? statusForError(result.error.code) : 200,
  })
}

export async function DELETE(
  _request: NextRequest,
  route: { params: Promise<{ membershipId: string }> }
) {
  const context = await getProjectsApiContext()
  if (!context) return unauthorized()
  const guard = await requireMembersManageAccess(context.orgId)
  if (guard.response) return guard.response

  const { membershipId } = await route.params
  if (membershipId === guard.viewer.membershipId) {
    return Response.json(
      {
        data: null,
        error: {
          code: 'auth/forbidden',
          message: 'You cannot remove yourself from the organization.',
        },
      },
      { status: 403 }
    )
  }

  const workspace = await getWorkspace()
  const result = await workspace.members.delete(context.orgId, membershipId)
  return Response.json(result, {
    status: result.error ? statusForError(result.error.code) : 200,
  })
}
