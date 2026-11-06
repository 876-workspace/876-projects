import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import type { NextRequest } from 'next/server'

import {
  issueTemplateDefinitionSchema,
  issueTemplateFailure,
  issueTemplateRequest,
  type IssueTemplateRouteContext,
} from '@/lib/api/issue-templates'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

const updateSchema = z.strictObject({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  definition: issueTemplateDefinitionSchema.optional(),
})

export async function GET(_request: Request, context: IssueTemplateRouteContext) {
  const ctx = await issueTemplateRequest(null, context, null, '')
  if ('response' in ctx) return ctx.response
  const result = await projects.issueTemplates.retrieve(ctx.orgId, ctx.templateId, {
    actorMembershipId: ctx.actorMembershipId,
  })
  if (result.error || !result.data)
    return issueTemplateFailure(result.error, 'The template could not be loaded.')
  return apiJson({ data: result.data })
}

export async function PATCH(request: NextRequest, context: IssueTemplateRouteContext) {
  const ctx = await issueTemplateRequest(
    request,
    context,
    updateSchema,
    'Enter a valid template update.',
    'projects.edit'
  )
  if ('response' in ctx) return ctx.response
  const result = await projects.issueTemplates.update(ctx.orgId, ctx.templateId, ctx.input, {
    actorMembershipId: ctx.actorMembershipId,
  })
  if (result.error || !result.data)
    return issueTemplateFailure(result.error, 'The template could not be updated.')
  return apiJson({ data: result.data })
}

export async function DELETE(_request: Request, context: IssueTemplateRouteContext) {
  const ctx = await issueTemplateRequest(null, context, null, '', 'projects.edit')
  if ('response' in ctx) return ctx.response
  const result = await projects.issueTemplates.delete(ctx.orgId, ctx.templateId, {
    actorMembershipId: ctx.actorMembershipId,
  })
  if (result.error || !result.data)
    return issueTemplateFailure(result.error, 'The template could not be deleted.')
  return apiJson({ data: result.data })
}
