import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { requireApiPermission } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'

export const runtime = 'nodejs'
type Context = { params: Promise<{ teamId: string }> }
const schema = z.strictObject({ parentTeamId: z.string().min(1).nullable() })

export async function POST(request: Request, { params }: Context) {
  const auth = await requireApiPermission('teams.manage-hierarchy')
  if (auth.response) return auth.response
  const input = schema.safeParse(await request.json().catch(() => null))
  if (!input.success)
    return apiJson(
      { error: 'Choose a valid parent Team or the top level.' },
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
  const result = await projects.teams.hierarchy.previewParentChange(
    auth.orgId,
    teamId,
    input.data.parentTeamId,
    { actorMembershipId }
  )
  if (result.error || !result.data)
    return apiJson(
      {
        error:
          result.error?.message ??
          'The hierarchy change could not be previewed.',
      },
      {
        status:
          result.error?.code === 'projects/forbidden' ||
          result.error?.code === 'projects/team-hierarchy-forbidden'
            ? 403
            : result.error?.code === 'projects/identity-unavailable'
              ? 503
              : 409,
      }
    )
  return apiJson({ data: result.data })
}
