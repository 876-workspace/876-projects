import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import type { NextRequest } from 'next/server'

import { csvDownload, searchParamsOf, serviceFailure } from '@/app/api/_lib/reporting-api'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { projects } from '@/lib/clients/projects'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { getAuthSession } from '@/lib/auth/session'
import {
  createTimeSessionClient,
  unixSecondsToDateOnly,
} from '@/lib/clients/time'
import { exportTimeEntriesQuerySchema } from '@/types/integrations'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return ''
  const text = String(value)
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export async function GET(request: NextRequest) {
  const auth: ApiContext = await requireApiAccess({
    module: 'time-tracking',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response

  const parsed = exportTimeEntriesQuerySchema.safeParse(searchParamsOf(request))
  if (!parsed.success)
    return apiJson({ error: 'Enter a valid export query.' }, { status: 422 })

  const policy = await projects.tenants.checkExportPolicy(auth.orgId)
  if (policy.error || !policy.data) return serviceFailure(policy.error, 'Export is unavailable.')

  const session = await getAuthSession()
  const accessToken =
    session.user !== null ? (session.accessToken ?? undefined) : undefined
  const time = createTimeSessionClient(accessToken)
  const result = await time.entries.list(auth.orgId, {
    contextService: 'projects',
    ...(parsed.data.projectId !== undefined
      ? { parentContextId: parsed.data.projectId }
      : {}),
    ...(parsed.data.userId !== undefined
      ? { workerId: parsed.data.userId }
      : {}),
    ...(parsed.data.from !== undefined
      ? { from: unixSecondsToDateOnly(parsed.data.from) }
      : {}),
    ...(parsed.data.to !== undefined
      ? { to: unixSecondsToDateOnly(parsed.data.to) }
      : {}),
  })
  if (result.error)
    return apiJson(
      { error: result.error.message },
      { status: projectsErrorStatus(result.error.code) }
    )

  const header = [
    'id',
    'workerId',
    'workDate',
    'startedAt',
    'endedAt',
    'durationMinutes',
    'source',
    'contextResource',
    'contextId',
    'parentContextId',
    'approvalStatus',
    'note',
  ]
  const lines = result.data.data.map((entry) =>
    [
      entry.id,
      entry.workerId,
      entry.workDate,
      entry.startedAt,
      entry.endedAt,
      entry.durationMinutes,
      entry.source,
      entry.contextResource,
      entry.contextId,
      entry.parentContextId,
      entry.approvalStatus,
      entry.note,
    ]
      .map(csvCell)
      .join(',')
  )
  return csvDownload([header.join(','), ...lines].join('\n') + '\n', 'time-entries.csv')
}
