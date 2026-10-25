import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { createTeamSchema } from '@876/projects/teams'
import type { NextRequest } from 'next/server'

import { requireApiPermission } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'

export const runtime = 'nodejs'

async function actor(auth: { orgId: string; userId: string }) {
  return resolveTeamActorMembershipId(auth.orgId, auth.userId)
}

function statusFor(code: string | undefined): 400 | 403 | 404 | 409 | 502 | 503 {
  if (code === 'projects/not-found' || code === 'projects/team-not-found')
    return 404
  if (code === 'projects/forbidden') return 403
  if (
    code === 'projects/team-limit-reached' ||
    code === 'projects/team-key-taken'
  )
    return 409
  if (code === 'projects/identity-unavailable') return 503
  if (code?.startsWith('projects/team-')) return 400
  return 502
}

export async function GET() {
  const auth = await requireApiPermission('projects.view')
  if (auth.response) return auth.response

  const membershipId = await actor(auth)
  if (!membershipId)
    return apiJson({ error: 'Your organization Membership could not be verified.' }, { status: 503 })

  const result = await projects.teams.list(
    auth.orgId,
    { includeRetired: true },
    { actorMembershipId: membershipId }
  )
  if (result.error || !result.data)
    return apiJson(
      { error: result.error?.message ?? 'Teams could not be loaded.' },
      { status: statusFor(result.error?.code) }
    )

  return apiJson({ data: result.data.data })
}

export async function POST(request: NextRequest) {
  const auth = await requireApiPermission('teams.create')
  if (auth.response) return auth.response

  const body = await request.json().catch(() => null)
  const parsed = createTeamSchema.safeParse(body)
  if (!parsed.success)
    return apiJson({ error: 'Enter valid Team details.' }, { status: 422 })

  const membershipId = await actor(auth)
  if (!membershipId)
    return apiJson({ error: 'Your organization Membership could not be verified.' }, { status: 503 })

  const result = await projects.teams.create(auth.orgId, parsed.data, {
    actorMembershipId: membershipId,
  })
  if (result.error || !result.data)
    return apiJson(
      { error: result.error?.message ?? 'The Team could not be created.' },
      { status: statusFor(result.error?.code) }
    )

  return apiJson({ data: result.data }, { status: 201 })
}
