import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import type { NextRequest } from 'next/server'

import {
  teamTriageError,
  teamTriageRequest,
  type TeamTriageContext,
} from '@/lib/api/team-triage'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

const optionalId = z.string().trim().min(1).nullable().optional()
const bodies = {
  accept: z.strictObject({
    assigneeUserId: optionalId,
    projectId: optionalId,
    cycleId: optionalId,
  }),
  decline: z.strictObject({ reason: z.string().trim().min(1).max(10000) }),
  duplicate: z.strictObject({ canonicalIssueRef: z.string().trim().min(1) }),
  snooze: z.strictObject({ until: z.number().int().positive() }),
} as const
const messages = {
  accept: 'The item could not be accepted.',
  decline: 'Enter a reason for declining this item.',
  duplicate: 'Enter the Issue this duplicates.',
  snooze: 'Choose a future time to snooze until.',
} as const

export async function POST(request: NextRequest, context: TeamTriageContext) {
  const action = (await context.params).action
  if (
    action !== 'accept' &&
    action !== 'decline' &&
    action !== 'duplicate' &&
    action !== 'snooze'
  )
    return apiJson({ error: 'Unknown triage action.' }, { status: 404 })
  const ctx = await teamTriageRequest(
    request,
    context,
    'projects.edit',
    bodies[action] as z.ZodType<Record<string, unknown>>,
    messages[action]
  )
  if ('response' in ctx) return ctx.response
  const args = [ctx.orgId, ctx.teamId, ctx.issueRef] as const
  const options = { actorMembershipId: ctx.actorMembershipId }
  const input = ctx.input
  const result =
    action === 'accept'
      ? await projects.teamTriage.accept(...args, input, options)
      : action === 'decline'
        ? await projects.teamTriage.decline(
            ...args,
            input as { reason: string },
            options
          )
        : action === 'duplicate'
          ? await projects.teamTriage.duplicate(
              ...args,
              input as { canonicalIssueRef: string },
              options
            )
          : await projects.teamTriage.snooze(
              ...args,
              input as { until: number },
              options
            )
  if (result.error || !result.data)
    return teamTriageError(result.error, messages[action])
  return apiJson({ data: result.data })
}
