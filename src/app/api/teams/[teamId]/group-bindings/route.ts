import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import type { NextRequest } from 'next/server'
import { requireApiPermission } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'

export const runtime = 'nodejs'
type Context = { params: Promise<{ teamId: string }> }
const createSchema = z.object({
  groupId: z.string().min(1),
  onUnbind: z.enum(['remove_group_sourced', 'convert_to_direct']),
})
const statusFor = (code?: string) =>
  code === 'projects/team-not-found'
    ? 404
    : code === 'projects/forbidden'
      ? 403
      : code === 'projects/identity-unavailable'
        ? 503
        : code?.startsWith('projects/team-')
          ? 400
          : 502

export async function GET(_request: Request, { params }: Context) {
  const auth = await requireApiPermission('projects.view')
  if (auth.response) return auth.response
  const [{ teamId }, actorMembershipId] = await Promise.all([
    params,
    resolveTeamActorMembershipId(auth.orgId, auth.userId),
  ])
  if (!actorMembershipId)
    return apiJson(
      { error: 'Your organization Membership could not be verified.' },
      { status: 503 }
    )
  const result = await projects.teams.groupBindings.list(auth.orgId, teamId, {
    actorMembershipId,
  })
  if (result.error || !result.data)
    return apiJson(
      { error: result.error?.message ?? 'Group bindings could not be loaded.' },
      { status: statusFor(result.error?.code) }
    )
  return apiJson({ data: result.data.data })
}

export async function POST(request: NextRequest, { params }: Context) {
  const auth = await requireApiPermission('projects.view')
  if (auth.response) return auth.response
  const input = createSchema.safeParse(await request.json().catch(() => null))
  if (!input.success)
    return apiJson(
      { error: 'Choose a Group and an unbind policy.' },
      { status: 422 }
    )
  const [{ teamId }, actorMembershipId] = await Promise.all([
    params,
    resolveTeamActorMembershipId(auth.orgId, auth.userId),
  ])
  if (!actorMembershipId)
    return apiJson(
      { error: 'Your organization Membership could not be verified.' },
      { status: 503 }
    )
  const result = await projects.teams.groupBindings.create(
    auth.orgId,
    teamId,
    input.data,
    { actorMembershipId }
  )
  if (result.error || !result.data)
    return apiJson(
      { error: result.error?.message ?? 'Group could not be connected.' },
      { status: statusFor(result.error?.code) }
    )
  return apiJson({ data: result.data }, { status: 201 })
}
