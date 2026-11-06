import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import {
  teamWorkflowError,
  teamWorkflowRequest,
  type TeamWorkflowContext,
} from '@/lib/api/team-workflow'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

export async function POST(_request: Request, context: TeamWorkflowContext) {
  const ctx = await teamWorkflowRequest(null, context, null, '')
  if ('response' in ctx) return ctx.response
  const result = await projects.workflowStates.customizeTeam(
    ctx.orgId,
    ctx.teamId,
    { actorMembershipId: ctx.actorMembershipId }
  )
  if (result.error || !result.data)
    return teamWorkflowError(
      result.error,
      'The Team workflow could not be customized.'
    )
  return apiJson({ data: result.data.data })
}
