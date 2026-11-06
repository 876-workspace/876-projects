import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { requireApiPermission } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'

export const runtime = 'nodejs'

type Context = { params: Promise<{ teamId: string; membershipId: string }> }
const roleSchema = z.object({ role: z.enum(['owner', 'member']) })

function statusFor(code?: string): number {
  if (code === 'projects/team-not-found' || code === 'projects/not-found')
    return 404
  if (code === 'projects/forbidden') return 403
  if (code === 'projects/identity-unavailable') return 503
  if (code?.startsWith('projects/team-')) return 400
  return 502
}

async function routeContext(
  context: Context,
  auth: { orgId: string; userId: string }
) {
  const [{ teamId, membershipId: target }, actorMembershipId] =
    await Promise.all([
      context.params,
      resolveTeamActorMembershipId(auth.orgId, auth.userId),
    ])
  return { teamId, target, actorMembershipId }
}

export async function PATCH(request: Request, context: Context) {
  const auth = await requireApiPermission('projects.view')
  if (auth.response) return auth.response
  const parsed = roleSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success)
    return apiJson({ error: 'Choose a valid Team role.' }, { status: 422 })
  const { teamId, target, actorMembershipId } = await routeContext(
    context,
    auth
  )
  if (!actorMembershipId)
    return apiJson(
      { error: 'Your organization Membership could not be verified.' },
      { status: 503 }
    )
  const result = await projects.teams.members.updateRole(
    auth.orgId,
    teamId,
    target,
    parsed.data.role,
    { actorMembershipId }
  )
  if (result.error || !result.data)
    return apiJson(
      { error: result.error?.message ?? 'Team role could not be updated.' },
      { status: statusFor(result.error?.code) }
    )
  return apiJson({ data: result.data })
}

export async function DELETE(_request: Request, context: Context) {
  const auth = await requireApiPermission('projects.view')
  if (auth.response) return auth.response
  const { teamId, target, actorMembershipId } = await routeContext(
    context,
    auth
  )
  if (!actorMembershipId)
    return apiJson(
      { error: 'Your organization Membership could not be verified.' },
      { status: 503 }
    )
  const result = await projects.teams.members.remove(
    auth.orgId,
    teamId,
    target,
    { actorMembershipId }
  )
  if (result.error || !result.data)
    return apiJson(
      { error: result.error?.message ?? 'Team member could not be removed.' },
      { status: statusFor(result.error?.code) }
    )
  return apiJson({ data: result.data })
}
