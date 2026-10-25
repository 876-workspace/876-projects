import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'

import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { getAuthSession } from '@/lib/auth/session'
import { createTimeSessionClient } from '@/lib/clients/time'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

type Context = { params: Promise<{ timesheetId: string }> }

const approveTimesheetSchema = z.strictObject({
  note: z.string().trim().max(10000).nullable().optional(),
})

export async function POST(request: Request, { params }: Context) {
  const auth: ApiContext = await requireApiAccess({
    module: 'time-tracking',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response

  const body = await request.json().catch(() => null)
  const parsed = approveTimesheetSchema.safeParse(body)
  if (!parsed.success) return apiJson({ error: 'Enter a valid note.' }, { status: 422 })

  const { timesheetId } = await params
  const session = await getAuthSession()
  const accessToken =
    session.user !== null ? (session.accessToken ?? undefined) : undefined
  const time = createTimeSessionClient(accessToken)
  const result = await time.timesheets.approve(
    auth.orgId,
    decodeURIComponent(timesheetId),
    { note: parsed.data.note ?? undefined }
  )
  if (result.error)
    return apiJson(
      { error: result.error.message },
      { status: projectsErrorStatus(result.error.code) }
    )

  return apiJson({ data: result.data })
}
