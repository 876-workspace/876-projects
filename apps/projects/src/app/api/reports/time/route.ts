import 'server-only'

import { apiJson } from '@876/core/api'
import { z } from 'zod'

import {
  csvDownload,
  searchParamsOf,
  serviceFailure,
} from '@/app/api/_lib/reporting-api'
import {
  reportFormatSchema,
  timeReportGroupSchema,
  unixSecondsSchema,
} from '@/types/reporting'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { getAuthSession } from '@/lib/auth/session'
import { createTimeSessionClient, unixSecondsToDateOnly } from '@/lib/clients/time'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

const timeQuerySchema = z.strictObject({
  groupBy: timeReportGroupSchema.default('project'),
  from: unixSecondsSchema,
  to: unixSecondsSchema,
  projectId: z.string().trim().min(1).optional(),
  format: reportFormatSchema.optional(),
})

export async function GET(request: Request) {
  const auth: ApiContext = await requireApiAccess({
    module: 'time-tracking',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response

  const parsed = timeQuerySchema.safeParse(searchParamsOf(request))
  if (!parsed.success || parsed.data.to <= parsed.data.from)
    return apiJson({ error: 'Enter a valid report period.' }, { status: 422 })

  const { from, to, projectId, format } = parsed.data
  const session = await getAuthSession()
  const accessToken =
    session.user !== null ? (session.accessToken ?? undefined) : undefined
  const time = createTimeSessionClient(accessToken)
  void projectId
  const summary = await time.summaries.retrieve(auth.orgId, {
    from: unixSecondsToDateOnly(from),
    to: unixSecondsToDateOnly(to),
    contextService: 'projects',
  })
  if (summary.error || !summary.data)
    return serviceFailure(summary.error, 'The time report could not be loaded.')

  if (format === 'csv') {
    const rows = [
      'group,minutes',
      ...summary.data.byContext.map((group) => `${group.key},${group.minutes}`),
    ]
    return csvDownload(rows.join('\n'), 'time-report.csv')
  }

  return apiJson({ data: summary.data })
}
