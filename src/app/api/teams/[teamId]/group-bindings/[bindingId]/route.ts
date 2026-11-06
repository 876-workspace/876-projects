import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import type { NextRequest } from 'next/server'
import { requireApiPermission } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'

export const runtime = 'nodejs'
type Context = { params: Promise<{ teamId: string; bindingId: string }> }
const schema = z.object({
  choice: z.enum(['remove_group_sourced', 'convert_to_direct']),
})
const statusFor = (code?: string): 400 | 403 | 404 | 502 | 503 =>
  code === 'projects/team-not-found'
    ? 404
    : code === 'projects/forbidden'
      ? 403
      : code === 'projects/identity-unavailable'
        ? 503
        : code?.startsWith('projects/team-')
          ? 400
          : 502

export async function DELETE(request: NextRequest, { params }: Context) {
  const auth = await requireApiPermission('projects.view')
  if (auth.response) return auth.response
  const input = schema.safeParse(await request.json().catch(() => null))
  if (!input.success)
    return apiJson(
      { error: 'Choose how Group sourced memberships should be handled.' },
      { status: 422 }
    )
  const [{ teamId, bindingId }, actorMembershipId] = await Promise.all([
    params,
    resolveTeamActorMembershipId(auth.orgId, auth.userId),
  ])
  if (!actorMembershipId)
    return apiJson(
      { error: 'Your organization Membership could not be verified.' },
      { status: 503 }
    )
  const result = await projects.teams.groupBindings.unbind(
    auth.orgId,
    teamId,
    bindingId,
    input.data.choice,
    { actorMembershipId }
  )
  if (result.error || !result.data)
    return apiJson(
      { error: result.error?.message ?? 'Group binding could not be removed.' },
      { status: statusFor(result.error?.code) }
    )
  return apiJson({ data: result.data })
}
