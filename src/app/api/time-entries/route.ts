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
  unixSecondsToDateOnly,
} from '@/lib/clients/time'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

const createTimeEntrySchema = z.strictObject({
  projectId: z.string().trim().min(1),
  issueId: z.string().trim().min(1).optional(),
  startedAt: z.number().int().nonnegative(),
  endedAt: z.number().int().nonnegative(),
  note: z.string().trim().max(10000).nullable().optional(),
})

export async function POST(request: Request) {
  const auth: ApiContext = await requireApiAccess({
    module: 'time-tracking',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response

  const body = await request.json().catch(() => null)
  const parsed = createTimeEntrySchema.safeParse(body)
  if (!parsed.success)
    return apiJson(
      { error: 'Enter a project and the time that was worked.' },
      { status: 422 }
    )

  const session = await getAuthSession()
  const accessToken =
    session.user !== null ? (session.accessToken ?? undefined) : undefined
  const time = createTimeSessionClient(accessToken)
  const isWorkItem = parsed.data.issueId !== undefined
  const result = await time.entries.create(auth.orgId, {
    workDate: unixSecondsToDateOnly(parsed.data.startedAt),
    startedAt: parsed.data.startedAt,
    endedAt: parsed.data.endedAt,
    note: parsed.data.note ?? undefined,
    source: 'manual',
    contextService: TIME_CONTEXT_SERVICE,
    contextResource: isWorkItem ? TIME_WORK_ITEM_RESOURCE : TIME_PROJECT_RESOURCE,
    contextId: isWorkItem
      ? (parsed.data.issueId as string)
      : parsed.data.projectId,
    parentContextResource: TIME_PROJECT_RESOURCE,
    parentContextId: parsed.data.projectId,
  })
  if (result.error)
    return apiJson(
      { error: result.error.message },
      { status: projectsErrorStatus(result.error.code) }
    )

  return apiJson({ data: result.data }, { status: 201 })
}
