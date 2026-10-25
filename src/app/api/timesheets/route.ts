import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'

import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { getAuthSession } from '@/lib/auth/session'
import {
  createTimeSessionClient,
  unixSecondsToDateOnly,
} from '@/lib/clients/time'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

const createTimesheetSchema = z.strictObject({
  periodStart: z.number().int().nonnegative(),
  periodEnd: z.number().int().nonnegative(),
  note: z.string().trim().max(10000).nullable().optional(),
})

export async function POST(request: Request) {
  const auth: ApiContext = await requireApiAccess({
    module: 'time-tracking',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response

  const body = await request.json().catch(() => null)
  const parsed = createTimesheetSchema.safeParse(body)
  if (!parsed.success)
    return apiJson({ error: 'Enter a valid period.' }, { status: 422 })

  const session = await getAuthSession()
  const accessToken =
    session.user !== null ? (session.accessToken ?? undefined) : undefined
  const time = createTimeSessionClient(accessToken)
  const result = await time.timesheets.create(auth.orgId, {
    periodStart: unixSecondsToDateOnly(parsed.data.periodStart),
    periodEnd: unixSecondsToDateOnly(parsed.data.periodEnd),
    note: parsed.data.note ?? undefined,
  })
  if (result.error)
    return apiJson(
      { error: result.error.message },
      { status: projectsErrorStatus(result.error.code) }
    )

  return apiJson({ data: result.data }, { status: 201 })
}
