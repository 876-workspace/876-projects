import 'server-only'

import { z } from 'zod'
import {
  issueRetentionUpdateSchema,
  issueRetentionWindowSchema,
} from '@876/projects/contracts'
import { apiJson } from '@876/projects/shared/core/api'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'

type Context = { params: Promise<{ teamId: string }> }

async function actor(context: Context) {
  const auth = await requireApiAccess({
    module: 'issues',
    permission: 'projects.edit',
  })
  if (auth.response) return { response: auth.response }
  const { teamId } = await context.params
  const actorMembershipId = await resolveTeamActorMembershipId(
    auth.orgId,
    auth.userId
  )
  if (!actorMembershipId)
    return {
      response: apiJson(
        { error: 'Team membership is unavailable.' },
        { status: 403 }
      ),
    }
  return { orgId: auth.orgId, teamId, options: { actorMembershipId } }
}

function respond<T>(result: {
  data?: T | null
  error?: { message: string; code: string } | null
}) {
  if (result.error || !result.data)
    return apiJson(
      { error: result.error?.message ?? 'Issue retention is unavailable.' },
      { status: projectsErrorStatus(result.error?.code ?? '') }
    )
  return apiJson({ data: result.data })
}

export async function GET(_request: Request, context: Context) {
  const ctx = await actor(context)
  if (ctx.response) return ctx.response
  return respond(
    await projects.teams.getIssueRetention(ctx.orgId, ctx.teamId, ctx.options)
  )
}

export async function POST(request: Request, context: Context) {
  const ctx = await actor(context)
  if (ctx.response) return ctx.response
  const input = z
    .strictObject({ days: issueRetentionWindowSchema })
    .safeParse(await request.json().catch(() => null))
  if (!input.success)
    return apiJson(
      { error: 'Enter a retention window from 7 to 730 days.' },
      { status: 422 }
    )
  return respond(
    await projects.teams.previewIssueRetention(
      ctx.orgId,
      ctx.teamId,
      input.data.days,
      ctx.options
    )
  )
}

export async function PUT(request: Request, context: Context) {
  const ctx = await actor(context)
  if (ctx.response) return ctx.response
  const input = issueRetentionUpdateSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!input.success)
    return apiJson(
      { error: 'Review the retention window before saving it.' },
      { status: 422 }
    )
  return respond(
    await projects.teams.updateIssueRetention(
      ctx.orgId,
      ctx.teamId,
      input.data,
      ctx.options
    )
  )
}
