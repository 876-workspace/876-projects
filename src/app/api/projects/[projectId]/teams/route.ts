import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import type { NextRequest } from 'next/server'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'

export const runtime = 'nodejs'
type Context = { params: Promise<{ projectId: string }> }
const createSchema = z.object({ teamId: z.string().min(1), role: z.enum(['lead', 'contributor']) })
const statusFor = (code?: string): 400 | 403 | 404 | 409 | 502 | 503 => code === 'projects/team-not-found' || code === 'projects/project-not-found' ? 404 : code === 'projects/forbidden' ? 403 : code === 'projects/team-key-taken' || code === 'projects/project-lead-team-required' ? 409 : code === 'projects/identity-unavailable' ? 503 : 400

export async function GET(_request: Request, { params }: Context) {
  const auth = await requireApiAccess({ module: 'projects', permission: 'projects.view' })
  if (auth.response) return auth.response
  const [{ projectId }, actorMembershipId] = await Promise.all([params, resolveTeamActorMembershipId(auth.orgId, auth.userId)])
  if (!actorMembershipId) return apiJson({ error: 'Your organization Membership could not be verified.' }, { status: 503 })
  const result = await projects.projectTeams.list(auth.orgId, projectId, { actorMembershipId })
  if (result.error || !result.data) return apiJson({ error: result.error?.message ?? 'Project Teams could not be loaded.' }, { status: statusFor(result.error?.code) })
  return apiJson({ data: result.data.data })
}

export async function POST(request: NextRequest, { params }: Context) {
  const auth = await requireApiAccess({ module: 'projects', permission: 'projects.edit' })
  if (auth.response) return auth.response
  const input = createSchema.safeParse(await request.json().catch(() => null))
  if (!input.success) return apiJson({ error: 'Choose a Team and role.' }, { status: 422 })
  const [{ projectId }, actorMembershipId] = await Promise.all([params, resolveTeamActorMembershipId(auth.orgId, auth.userId)])
  if (!actorMembershipId) return apiJson({ error: 'Your organization Membership could not be verified.' }, { status: 503 })
  const result = await projects.projectTeams.add(auth.orgId, projectId, input.data, { actorMembershipId })
  if (result.error || !result.data) return apiJson({ error: result.error?.message ?? 'The Team could not be added.' }, { status: statusFor(result.error?.code) })
  return apiJson({ data: result.data }, { status: 201 })
}
