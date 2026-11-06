import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import type { NextRequest } from 'next/server'
import {
  teamWorkflowError,
  teamWorkflowRequest,
  type TeamWorkflowContext,
} from '@/lib/api/team-workflow'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'
const schema = z.object({ stateIds: z.array(z.string().min(1)).min(1) })

export async function POST(request: NextRequest, context: TeamWorkflowContext) {
  const ctx = await teamWorkflowRequest(
    request,
    context,
    schema,
    'Provide the workflow states in their new order.'
  )
  if ('response' in ctx) return ctx.response
  const result = await projects.workflowStates.reorderTeamStates(
    ctx.orgId,
    ctx.teamId,
    ctx.input.stateIds,
    { actorMembershipId: ctx.actorMembershipId }
  )
  if (result.error || !result.data)
    return teamWorkflowError(
      result.error,
      'The workflow order could not be changed.'
    )
  return apiJson({ data: result.data.data })
}
