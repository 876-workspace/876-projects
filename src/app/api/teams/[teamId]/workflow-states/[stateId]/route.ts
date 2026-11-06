import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import type { NextRequest } from 'next/server'
import {
  colorSchema,
  teamWorkflowError,
  teamWorkflowRequest,
  type TeamWorkflowContext,
} from '@/lib/api/team-workflow'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'
const updateSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  color: colorSchema.optional(),
  isDefault: z.boolean().optional(),
})

export async function PATCH(
  request: NextRequest,
  context: TeamWorkflowContext
) {
  const ctx = await teamWorkflowRequest(
    request,
    context,
    updateSchema,
    'Enter a valid workflow state update.'
  )
  if ('response' in ctx) return ctx.response
  const result = await projects.workflowStates.updateTeamState(
    ctx.orgId,
    ctx.teamId,
    ctx.stateId,
    ctx.input,
    { actorMembershipId: ctx.actorMembershipId }
  )
  if (result.error || !result.data)
    return teamWorkflowError(
      result.error,
      'The workflow state could not be updated.'
    )
  return apiJson({ data: result.data })
}
