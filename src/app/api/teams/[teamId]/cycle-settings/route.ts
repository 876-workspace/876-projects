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

const putSchema = z.strictObject({
  enabled: z.boolean(),
  durationWeeks: z.number().int().min(1).max(8),
  cooldownWeeks: z.number().int().min(0).max(2),
  startWeekday: z.number().int().min(0).max(6),
  timezone: z.string().trim().min(1).max(64),
  upcomingCount: z.number().int().min(1).max(6),
  autoAddActiveIssues: z.boolean(),
  rollover: z.boolean(),
})

export async function GET(_request: Request, context: TeamTriageContext) {
  const ctx = await teamTriageRequest(null, context, 'projects.view', null, '')
  if ('response' in ctx) return ctx.response
  const result = await projects.teamCycles.getSettings(ctx.orgId, ctx.teamId, {
    actorMembershipId: ctx.actorMembershipId,
  })
  if (result.error || !result.data)
    return teamTriageError(
      result.error,
      'Cycle settings could not be loaded.'
    )
  return apiJson({ data: result.data })
}

export async function PUT(request: Request, context: TeamTriageContext) {
  const ctx = await teamTriageRequest(
    request,
    context,
    'projects.edit',
    putSchema,
    'Enter valid cycle settings.'
  )
  if ('response' in ctx) return ctx.response
  const result = await projects.teamCycles.putSettings(
    ctx.orgId,
    ctx.teamId,
    ctx.input,
    { actorMembershipId: ctx.actorMembershipId }
  )
  if (result.error || !result.data)
    return teamTriageError(
      result.error,
      'Cycle settings could not be saved.'
    )
  return apiJson({ data: result.data })
}
