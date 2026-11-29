import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { requireApiPermission } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'

export const runtime = 'nodejs'
type Context = { params: Promise<{ teamId: string; bindingId: string }> }

export async function GET(_request: Request, { params }: Context) {
  const auth = await requireApiPermission('projects.view')
  if (auth.response) return auth.response
  const [{ teamId, bindingId }, actorMembershipId] = await Promise.all([
    params,
    resolveTeamActorMembershipId(auth.orgId, auth.userId),
  ])
  if (!actorMembershipId)
    return apiJson(
      { error: 'Your organization Membership could not be verified.' },
      { status: 503 }
    )
  const result = await projects.teams.groupBindings.previewUnbind(
    auth.orgId,
    teamId,
    bindingId,
    { actorMembershipId }
  )
  if (result.error || !result.data)
    return apiJson(
      { error: result.error?.message ?? 'Unbind preview could not be loaded.' },
      {
        status:
          result.error?.code === 'projects/team-group-binding-not-found'
            ? 404
            : 502,
      }
    )
  return apiJson({ data: result.data })
}
