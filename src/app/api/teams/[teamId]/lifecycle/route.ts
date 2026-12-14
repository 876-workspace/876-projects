import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'

import {
  teamTriageError,
  teamTriageRequest,
  type TeamTriageContext,
} from '@/lib/api/team-triage'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

const lifecycleSchema = z.strictObject({
  status: z.enum(['active', 'retired']),
})

export async function POST(request: Request, context: TeamTriageContext) {
  const ctx = await teamTriageRequest(
    request,
    context,
    'projects.edit',
    lifecycleSchema,
    'Choose a valid Team status.'
  )
  if ('response' in ctx) return ctx.response
  const options = { actorMembershipId: ctx.actorMembershipId }
  const result =
    ctx.input.status === 'retired'
      ? await projects.teams.retire(ctx.orgId, ctx.teamId, options)
      : await projects.teams.restore(ctx.orgId, ctx.teamId, options)
  if (result.error || !result.data)
    return teamTriageError(
      result.error,
      'The Team status could not be changed.'
    )
  return apiJson({ data: result.data })
}
