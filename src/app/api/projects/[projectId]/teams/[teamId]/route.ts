import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import type { NextRequest } from 'next/server'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'

export const runtime = 'nodejs'
type Context = { params: Promise<{ projectId: string; teamId: string }> }
const schema = z.object({ role: z.enum(['lead', 'contributor']) })
const statusFor = (code?: string): 400 | 403 | 404 | 409 | 502 | 503 => code === 'projects/team-not-found' || code === 'projects/project-not-found' ? 404 : code === 'projects/forbidden' ? 403 : code === 'projects/project-lead-team-required' || code === 'projects/project-team-has-open-issues' ? 409 : code === 'projects/identity-unavailable' ? 503 : 400

export async function PATCH(request: NextRequest, { params }: Context) {
  const auth = await requireApiAccess({ module: 'projects', permission: 'projects.edit' })
  if (auth.response) return auth.response
  const input = schema.safeParse(await request.json().catch(() => null))
  if (!input.success) return apiJson({ error: 'Choose a valid Team role.' }, { status: 422 })
  const [{ projectId, teamId }, actorMembershipId] = await Promise.all([params, resolveTeamActorMembershipId(auth.orgId, auth.userId)])
  if (!actorMembershipId) return apiJson({ error: 'Your organization Membership could not be verified.' }, { status: 503 })
  const result = await projects.projectTeams.updateRole(auth.orgId, projectId, teamId, input.data.role, { actorMembershipId })
  if (result.error || !result.data) return apiJson({ error: result.error?.message ?? 'The Team role could not be updated.' }, { status: statusFor(result.error?.code) })
  return apiJson({ data: result.data })
}

export async function DELETE(_request: Request, { params }: Context) {
  const auth = await requireApiAccess({ module: 'projects', permission: 'projects.edit' })
  if (auth.response) return auth.response
  const [{ projectId, teamId }, actorMembershipId] = await Promise.all([params, resolveTeamActorMembershipId(auth.orgId, auth.userId)])
  if (!actorMembershipId) return apiJson({ error: 'Your organization Membership could not be verified.' }, { status: 503 })
  const result = await projects.projectTeams.remove(auth.orgId, projectId, teamId, { actorMembershipId })
  if (result.error?.code === 'projects/project-team-has-open-issues') {
    const details = result.error.details as { openIssueCount?: number } | undefined
    const count = details?.openIssueCount
    return apiJson({ error: `${typeof count === 'number' ? `${count} open ${count === 1 ? 'Issue' : 'Issues'} still belong` : 'Open Issues still belong'} to this Team in the Project. Move them to another Team or close them, then remove the Team.` }, { status: 409, code: result.error.code })
  }
  if (result.error || !result.data) return apiJson({ error: result.error?.message ?? 'The Team could not be removed.' }, { status: statusFor(result.error?.code) })
  return apiJson({ data: result.data })
}
