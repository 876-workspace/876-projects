import 'server-only'

import { projectsReportRegistry } from '@876/projects/reports'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'

import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { reportUnavailableReason } from '@/features/reports/report-access'
import { requireReportActor } from '@/features/reports/saved/api-access'
import { setReportPin } from '@/features/reports/saved/pins'

const bodySchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('report'),
    key: z.string().min(1),
    pinned: z.boolean(),
  }),
  z.strictObject({
    type: z.literal('saved'),
    id: z.string().min(1),
    pinned: z.boolean(),
  }),
])

/** Pins or unpins a report or saved report for the signed-in user. */
export async function PUT(request: Request) {
  const auth = await requireReportActor()
  if (auth.response !== null) return auth.response
  const body = bodySchema.safeParse(await request.json().catch(() => null))
  if (!body.success)
    return apiJson({ error: 'Choose a report to pin.' }, { status: 422 })
  if (body.data.type === 'report') {
    const definition = projectsReportRegistry.get(body.data.key)
    if (!definition)
      return apiJson({ error: 'There is no such report.' }, { status: 422 })
    const reason = reportUnavailableReason(auth.access, definition)
    if (reason) return apiJson({ error: reason }, { status: 403 })
  }

  const result = await setReportPin(auth.orgId, auth.actor, body.data)
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: { pinned: body.data.pinned } })
}
