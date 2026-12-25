import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import {
  issueDraftPublishingSchema,
  workKindSchema,
} from '@876/projects/contracts'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { loadIssueRows } from '@/features/projects/issues/load-issue-rows'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import {
  authorizeListView,
  badViewRequest,
  readIssueScope,
  readViewListParams,
  viewFailure,
} from '@/lib/views/view-api'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

const createIssueSchema = z.strictObject({
  savedDraft: issueDraftPublishingSchema.optional(),
  templateId: z.string().trim().min(1).optional(),
  selectionSource: z
    .strictObject({
      issueRef: z.string().trim().min(1).max(100),
      relationship: z.enum(['related', 'child']),
      draftId: z.uuid(),
    })
    .optional(),
  title: z.string().trim().min(1).max(300),
  summary: z.string().trim().min(1).max(280).nullable().optional(),
  projectId: z.string().trim().min(1).nullable().optional(),
  teamId: z.string().trim().min(1).optional(),
  description: z.string().trim().nullable().optional(),
  status: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
    .optional(),
  typeKey: z.string().trim().min(1).max(100).optional(),
  workKind: workKindSchema.nullable().optional(),
  goalId: z.string().trim().min(1).nullable().optional(),
  taskListId: z.string().trim().min(1).nullable().optional(),
  cycleId: z.string().trim().min(1).nullable().optional(),
  introducedInReleaseId: z.string().trim().min(1).nullable().optional(),
  priority: z.enum(['none', 'low', 'medium', 'high', 'urgent']).optional(),
  assigneeUserId: z.string().trim().min(1).nullable().optional(),
  parentIssueId: z.string().trim().min(1).nullable().optional(),
  estimate: z.number().int().min(0).max(100).nullable().optional(),
  dueDate: z.number().int().nullable().optional(),
  plannedStartDate: z.number().int().nullable().optional(),
  plannedFinishDate: z.number().int().nullable().optional(),
  plannedDurationMinutes: z.number().int().min(0).nullable().optional(),
  percentComplete: z.number().int().min(0).max(100).nullable().optional(),
  labelIds: z.array(z.string().trim().min(1)).optional(),
  customFields: z
    .array(
      z.strictObject({
        fieldId: z.string().trim().min(1),
        value: z.union([
          z.string(),
          z.number(),
          z.boolean(),
          z.array(z.string().trim().min(1)),
          z.null(),
        ]),
      })
    )
    .optional(),
  position: z.number().int().optional(),
})

/** One page of Issues for a view, within one record when the list names it. */
export async function GET(request: Request) {
  const search = new URL(request.url).searchParams
  const access = await authorizeListView('projects.issues')
  if (access.response) return access.response
  const params = readViewListParams(search, access.resource)
  if (params.error !== undefined) return badViewRequest(params.error)
  const result = await loadIssueRows(
    access.orgId,
    access.actor,
    params,
    readIssueScope(search)
  )
  if (result.error) return viewFailure(result.error)
  return apiJson({ data: result.data })
}

export async function POST(request: NextRequest) {
  const auth: ApiContext = await requireApiAccess({
    module: 'issues',
    permission: 'issues.create',
  })
  if (auth.response) return auth.response

  const body = await request.json().catch(() => null)
  const parsed = createIssueSchema.safeParse(body)
  if (!parsed.success)
    return apiJson({ error: 'Enter valid issue details.' }, { status: 422 })

  // Team default templates depend on whether the creator is a Team member.
  const actorMembershipId = await resolveTeamActorMembershipId(
    auth.orgId,
    auth.userId
  )
  const input = { ...parsed.data, creatorUserId: auth.userId }
  const result = actorMembershipId
    ? await projects.issues.create(auth.orgId, input, { actorMembershipId })
    : await projects.issues.create(auth.orgId, input)
  if (result.error || !result.data)
    return apiJson(
      { error: result.error?.message ?? 'The issue could not be created.' },
      { status: result.error ? projectsErrorStatus(result.error.code) : 400 }
    )

  return apiJson({ data: result.data }, { status: 201 })
}
