import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'

import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { getAuthSession } from '@/lib/auth/session'
import {
  createTimeSessionClient,
  TIME_CONTEXT_SERVICE,
  TIME_PROJECT_RESOURCE,
  TIME_WORK_ITEM_RESOURCE,
} from '@/lib/clients/time'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

type Context = { params: Promise<{ timeEntryId: string }> }

const updateTimeEntrySchema = z.strictObject({
  startedAt: z.number().int().nonnegative().optional(),
  endedAt: z.number().int().nonnegative().optional(),
  note: z.string().trim().max(10000).nullable().optional(),
  projectId: z.string().trim().min(1).optional(),
  issueId: z.string().trim().min(1).nullable().optional(),
})

export async function PATCH(request: Request, { params }: Context) {
  const auth: ApiContext = await requireApiAccess({
    module: 'time-tracking',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response

  const body = await request.json().catch(() => null)
  const parsed = updateTimeEntrySchema.safeParse(body)
  if (!parsed.success)
    return apiJson({ error: 'Enter the time that was worked.' }, { status: 422 })

  const { timeEntryId } = await params
  const session = await getAuthSession()
  const accessToken =
    session.user !== null ? (session.accessToken ?? undefined) : undefined
  const time = createTimeSessionClient(accessToken)
  const input: Record<string, unknown> = {}
  if (parsed.data.startedAt !== undefined) input.startedAt = parsed.data.startedAt
  if (parsed.data.endedAt !== undefined) input.endedAt = parsed.data.endedAt
  if (parsed.data.note !== undefined) input.note = parsed.data.note
  if (parsed.data.projectId !== undefined || parsed.data.issueId !== undefined) {
    const projectId = parsed.data.projectId
    const issueId = parsed.data.issueId ?? undefined
    if (projectId !== undefined) {
      input.contextService = TIME_CONTEXT_SERVICE
      if (issueId) {
        input.contextResource = TIME_WORK_ITEM_RESOURCE
        input.contextId = issueId
      } else {
        input.contextResource = TIME_PROJECT_RESOURCE
        input.contextId = projectId
      }
      input.parentContextResource = TIME_PROJECT_RESOURCE
      input.parentContextId = projectId
    }
  }
  const result = await time.entries.update(
    auth.orgId,
    decodeURIComponent(timeEntryId),
    input as Parameters<typeof time.entries.update>[2]
  )
  if (result.error)
    return apiJson(
      { error: result.error.message },
      { status: projectsErrorStatus(result.error.code) }
    )

  return apiJson({ data: result.data })
}

export async function DELETE(_request: Request, { params }: Context) {
  const auth: ApiContext = await requireApiAccess({
    module: 'time-tracking',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response

  const { timeEntryId } = await params
  const session = await getAuthSession()
  const accessToken =
    session.user !== null ? (session.accessToken ?? undefined) : undefined
  const time = createTimeSessionClient(accessToken)
  const result = await time.entries.delete(
    auth.orgId,
    decodeURIComponent(timeEntryId)
  )
  if (result.error)
    return apiJson(
      { error: result.error.message },
      { status: projectsErrorStatus(result.error.code) }
    )

  return apiJson({ data: result.data })
}
