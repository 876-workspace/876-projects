import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { updateTeamSchema } from '@876/projects/teams'
import type { NextRequest } from 'next/server'

import {
  teamTriageError,
  teamTriageRequest,
  type TeamTriageContext,
} from '@/lib/api/team-triage'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

/** Team settings update (Team owners only; the API enforces ownership for the acting Membership). */
export async function PATCH(request: NextRequest, context: TeamTriageContext) {
  const ctx = await teamTriageRequest(
    request,
    context,
    'projects.edit',
    updateTeamSchema,
    'Enter valid Team settings.'
  )
  if ('response' in ctx) return ctx.response
  const result = await projects.teams.update(ctx.orgId, ctx.teamId, ctx.input, {
    actorMembershipId: ctx.actorMembershipId,
  })
  if (result.error || !result.data)
    return teamTriageError(
      result.error,
      'The Team settings could not be saved.'
    )
  return apiJson({ data: result.data })
}
