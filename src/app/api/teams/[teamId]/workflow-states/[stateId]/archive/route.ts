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
const schema = z.object({ replacementStateId: z.string().min(1).optional() })

export async function POST(request: NextRequest, context: TeamWorkflowContext) {
  const ctx = await teamWorkflowRequest(
    request,
    context,
    schema,
    'Choose a valid replacement state.'
  )
  if ('response' in ctx) return ctx.response
  const result = await projects.workflowStates.archiveTeamState(
    ctx.orgId,
    ctx.teamId,
    ctx.stateId,
    ctx.input,
    { actorMembershipId: ctx.actorMembershipId }
  )
  if (result.error || !result.data)
    return teamWorkflowError(
      result.error,
      'The workflow state could not be archived.'
    )
  return apiJson({ data: result.data })
}
