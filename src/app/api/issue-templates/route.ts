import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import type { NextRequest } from 'next/server'

import {
  issueTemplateDefinitionSchema,
  issueTemplateFailure,
  issueTemplateRequest,
} from '@/lib/api/issue-templates'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

const createSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).nullable().optional(),
  teamId: z.string().trim().min(1).nullable().optional(),
  definition: issueTemplateDefinitionSchema,
})

export async function GET(request: NextRequest) {
  const ctx = await issueTemplateRequest(null, null, null, '')
  if ('response' in ctx) return ctx.response
  const teamId = request.nextUrl.searchParams.get('teamId') ?? undefined
  const result = await projects.issueTemplates.list(
    ctx.orgId,
    teamId ? { teamId } : {},
    { actorMembershipId: ctx.actorMembershipId }
  )
  if (result.error || !result.data)
    return issueTemplateFailure(result.error, 'Templates could not be loaded.')
  return apiJson({ data: result.data.data })
}

export async function POST(request: NextRequest) {
  const ctx = await issueTemplateRequest(
    request,
    null,
    createSchema,
    'Enter a name and a valid template.',
    'projects.edit'
  )
  if ('response' in ctx) return ctx.response
  const result = await projects.issueTemplates.create(ctx.orgId, ctx.input, {
    actorMembershipId: ctx.actorMembershipId,
  })
  if (result.error || !result.data)
    return issueTemplateFailure(result.error, 'The template could not be saved.')
  return apiJson({ data: result.data }, { status: 201 })
}
