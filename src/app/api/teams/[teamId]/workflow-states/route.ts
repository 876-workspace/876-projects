import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import type { NextRequest } from 'next/server'
import {
  categorySchema,
  colorSchema,
  teamWorkflowError,
  teamWorkflowRequest,
  type TeamWorkflowContext,
} from '@/lib/api/team-workflow'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'
const createSchema = z.object({
  key: z.string().min(1).max(64),
  name: z.string().min(1).max(80),
  category: categorySchema,
  color: colorSchema,
  isDefault: z.boolean().optional(),
})

export async function GET(_request: Request, context: TeamWorkflowContext) {
  const ctx = await teamWorkflowRequest(null, context, null, '')
  if ('response' in ctx) return ctx.response
  const result = await projects.workflowStates.listTeamStates(
    ctx.orgId,
    ctx.teamId,
    { actorMembershipId: ctx.actorMembershipId }
  )
  if (result.error || !result.data)
    return teamWorkflowError(
      result.error,
      'Workflow states could not be loaded.'
    )
  return apiJson({ data: result.data.data })
}

export async function POST(request: NextRequest, context: TeamWorkflowContext) {
  const ctx = await teamWorkflowRequest(
    request,
    context,
    createSchema,
    'Enter a name, category and color for the state.'
  )
  if ('response' in ctx) return ctx.response
  const result = await projects.workflowStates.createTeamState(
    ctx.orgId,
    ctx.teamId,
    ctx.input,
    { actorMembershipId: ctx.actorMembershipId }
  )
  if (result.error || !result.data)
    return teamWorkflowError(
      result.error,
      'The workflow state could not be added.'
    )
  return apiJson({ data: result.data }, { status: 201 })
}
