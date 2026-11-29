import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import type { NextRequest } from 'next/server'
import { requireApiPermission } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'

export const runtime = 'nodejs'

type Context = { params: Promise<{ teamId: string }> }
const addSchema = z.object({
  membershipId: z.string().min(1),
  role: z.enum(['owner', 'member']).optional(),
})

function statusFor(code?: string): number {
  if (code === 'projects/team-not-found' || code === 'projects/not-found')
    return 404
  if (code === 'projects/forbidden') return 403
  if (code === 'projects/identity-unavailable') return 503
  if (code?.startsWith('projects/team-')) return 400
  return 502
}

export async function GET(_request: Request, { params }: Context) {
  const auth = await requireApiPermission('projects.view')
  if (auth.response) return auth.response
  const [{ teamId }, membershipId] = await Promise.all([
    params,
    resolveTeamActorMembershipId(auth.orgId, auth.userId),
  ])
  if (!membershipId)
    return apiJson(
      { error: 'Your organization Membership could not be verified.' },
      { status: 503 }
    )
  const result = await projects.teams.members.list(auth.orgId, teamId, {
    actorMembershipId: membershipId,
  })
  if (result.error || !result.data)
    return apiJson(
      { error: result.error?.message ?? 'Team members could not be loaded.' },
      { status: statusFor(result.error?.code) }
    )
  return apiJson({ data: result.data.data })
}

export async function POST(request: NextRequest, { params }: Context) {
  const auth = await requireApiPermission('projects.view')
  if (auth.response) return auth.response
  const parsed = addSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success)
    return apiJson({ error: 'Enter a valid Team member.' }, { status: 422 })
  const [{ teamId }, membershipId] = await Promise.all([
    params,
    resolveTeamActorMembershipId(auth.orgId, auth.userId),
  ])
  if (!membershipId)
    return apiJson(
      { error: 'Your organization Membership could not be verified.' },
      { status: 503 }
    )
  const result = await projects.teams.members.add(
    auth.orgId,
    teamId,
    parsed.data,
    { actorMembershipId: membershipId }
  )
  if (result.error || !result.data)
    return apiJson(
      { error: result.error?.message ?? 'Team member could not be added.' },
      { status: statusFor(result.error?.code) }
    )
  return apiJson({ data: result.data }, { status: 201 })
}
