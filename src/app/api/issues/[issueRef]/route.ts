import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import {
  dependencyOrderModeSchema,
  dependencyOrderWarningSchema,
  issuePrioritySchema,
  workKindSchema,
  workflowStateKeySchema,
} from '@876/projects/contracts'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

type Context = { params: Promise<{ issueRef: string }> }

const customFieldValueSchema = z.strictObject({
  fieldId: z.string().trim().min(1),
  value: z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.array(z.string().trim().min(1)),
    z.null(),
  ]),
})

const updateIssueSchema = z
  .strictObject({
    projectId: z.string().trim().min(1).nullable().optional(),
    teamId: z.string().trim().min(1).optional(),
    title: z.string().trim().min(1).max(300).optional(),
    summary: z.string().trim().min(1).max(280).nullable().optional(),
    description: z.string().trim().nullable().optional(),
    status: workflowStateKeySchema.optional(),
    typeKey: z.string().trim().min(1).max(100).optional(),
    workKind: workKindSchema.nullable().optional(),
    goalId: z.string().trim().min(1).nullable().optional(),
    taskListId: z.string().trim().min(1).nullable().optional(),
    cycleId: z.string().trim().min(1).nullable().optional(),
    introducedInReleaseId: z.string().trim().min(1).nullable().optional(),
    priority: issuePrioritySchema.optional(),
    assigneeUserId: z.string().trim().min(1).nullable().optional(),
    parentIssueId: z.string().trim().min(1).nullable().optional(),
    estimate: z.number().int().min(0).max(100).nullable().optional(),
    dueDate: z.number().int().nullable().optional(),
    plannedStartDate: z.number().int().nullable().optional(),
    plannedFinishDate: z.number().int().nullable().optional(),
    plannedDurationMinutes: z.number().int().min(0).nullable().optional(),
    percentComplete: z.number().int().min(0).max(100).nullable().optional(),
    labelIds: z.array(z.string().trim().min(1)).optional(),
    customFields: z.array(customFieldValueSchema).optional(),
    position: z.number().int().optional(),
    expectedRevision: z.number().int().min(0).optional(),
    comment: z.string().trim().max(10000).nullable().optional(),
    dependencyOrder: dependencyOrderModeSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field is required.',
  })

export async function GET(_request: NextRequest, { params }: Context) {
  const auth: ApiContext = await requireApiAccess({
    module: 'issues',
    permission: 'issues.view',
  })
  if (auth.response) return auth.response

  const { issueRef } = await params
  const result = await projects.issues.retrieve(
    auth.orgId,
    decodeURIComponent(issueRef)
  )
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}

export async function PATCH(request: NextRequest, { params }: Context) {
  const auth: ApiContext = await requireApiAccess({
    module: 'issues',
    permission: 'issues.edit',
  })
  if (auth.response) return auth.response

  const body = await request.json().catch(() => null)
  const parsed = updateIssueSchema.safeParse(body)
  if (!parsed.success)
    return apiJson({ error: 'Enter a valid issue update.' }, { status: 422 })

  const { issueRef } = await params
  const result = await projects.issues.update(
    auth.orgId,
    decodeURIComponent(issueRef),
    { ...parsed.data, actorUserId: auth.userId }
  )
  if (result.error) {
    // Keep the Projects code so the browser can tell a revision conflict
    // or an unmet transition requirement from other failures. A dependency
    // order stop also carries the open predecessors so the browser can list them.
    const dependencyWarning = dependencyOrderWarningSchema.safeParse(
      (result.error.details as { dependencyWarning?: unknown } | undefined)
        ?.dependencyWarning
    )
    return apiJson(
      {
        error: dependencyWarning.success
          ? {
              code: result.error.code,
              message: result.error.message,
              details: { dependencyWarning: dependencyWarning.data },
            }
          : result.error.message,
      },
      {
        status: projectsErrorStatus(result.error.code),
        code: result.error.code,
      }
    )
  }

  return apiJson({ data: result.data })
}
