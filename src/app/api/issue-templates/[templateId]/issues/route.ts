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

const createSchema = z.object({
  title: z.string().trim().min(1).max(300),
  version: z.number().int().positive().optional(),
  teamId: z.string().trim().min(1).optional(),
  projectId: z.string().trim().min(1).nullable().optional(),
  description: z.string().trim().nullable().optional(),
  priority: z.enum(['none', 'low', 'medium', 'high', 'urgent']).optional(),
  assigneeUserId: z.string().trim().min(1).nullable().optional(),
  labelIds: z.array(z.string().trim().min(1)).optional(),
})

export async function POST(request: NextRequest, context: IssueTemplateRouteContext) {
  const ctx = await issueTemplateRequest(request, context, createSchema, 'Enter valid issue details.')
  if ('response' in ctx) return ctx.response
  const result = await projects.issueTemplates.createIssue(
    ctx.orgId,
    ctx.templateId,
    { ...ctx.input, creatorUserId: ctx.userId },
    { actorMembershipId: ctx.actorMembershipId }
  )
  if (result.error || !result.data)
    return issueTemplateFailure(result.error, 'The issue could not be created.')
  return apiJson({ data: result.data }, { status: 201 })
}
