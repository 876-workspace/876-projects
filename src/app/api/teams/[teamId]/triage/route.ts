import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'

import {
  teamTriageError,
  teamTriageRequest,
  type TeamTriageContext,
} from '@/lib/api/team-triage'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

export async function GET(_request: Request, context: TeamTriageContext) {
  const ctx = await teamTriageRequest(null, context, 'projects.view', null, '')
  if ('response' in ctx) return ctx.response
  const result = await projects.teamTriage.list(
    ctx.orgId,
    ctx.teamId,
    {},
    { actorMembershipId: ctx.actorMembershipId }
  )
  if (result.error || !result.data)
    return teamTriageError(
      result.error,
      'The triage inbox could not be loaded.'
    )
  return apiJson({ data: result.data })
}
