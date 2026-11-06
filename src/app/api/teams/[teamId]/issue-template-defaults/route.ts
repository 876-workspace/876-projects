import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import type { NextRequest } from 'next/server'

import {
  issueTemplateFailure,
  issueTemplateRequest,
  type IssueTemplateRouteContext,
} from '@/lib/api/issue-templates'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

const putSchema = z.strictObject({
  enabled: z.boolean(),
  memberTemplateId: z.string().min(1).nullable().optional(),
  nonMemberTemplateId: z.string().min(1).nullable().optional(),
})

export async function GET(_request: Request, context: IssueTemplateRouteContext) {
  const ctx = await issueTemplateRequest(null, context, null, '')
  if ('response' in ctx) return ctx.response
  const result = await projects.issueTemplates.getTeamDefaults(ctx.orgId, ctx.teamId, {
    actorMembershipId: ctx.actorMembershipId,
  })
  if (result.error || !result.data)
    return issueTemplateFailure(result.error, 'Default templates could not be loaded.')
  return apiJson({ data: result.data })
}

export async function PUT(request: NextRequest, context: IssueTemplateRouteContext) {
  const ctx = await issueTemplateRequest(
    request,
    context,
    putSchema,
    'Choose valid default templates.',
    'projects.edit'
  )
  if ('response' in ctx) return ctx.response
  const result = await projects.issueTemplates.putTeamDefaults(ctx.orgId, ctx.teamId, ctx.input, {
    actorMembershipId: ctx.actorMembershipId,
  })
  if (result.error || !result.data)
    return issueTemplateFailure(result.error, 'Default templates could not be saved.')
  return apiJson({ data: result.data })
}
