import 'server-only'

import {
  checkSavedReportSpec,
  savedReportSpecSchema,
} from '@876/projects/reports'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'

import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { reportUnavailableReason } from '@/features/reports/report-access'
import { requireReportActor } from '@/features/reports/saved/api-access'
import { projects } from '@/lib/clients/projects'

const bodySchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).nullable().optional(),
  visibility: z.enum(['personal', 'shared']),
  view: z.enum(['table', 'chart']),
  spec: savedReportSpecSchema,
})

/** Saves the query on screen as a named report. */
export async function POST(request: Request) {
  const auth = await requireReportActor()
  if (auth.response !== null) return auth.response

  const body = bodySchema.safeParse(await request.json().catch(() => null))
  if (!body.success)
    return apiJson({ error: 'Enter a name and a report.' }, { status: 422 })
  const { spec, view, ...details } = body.data
  const checked = checkSavedReportSpec(spec)
  if (checked.error !== null)
    return apiJson({ error: checked.error }, { status: 422 })
  const reason = reportUnavailableReason(auth.access, checked.definition)
  if (reason) return apiJson({ error: reason }, { status: 403 })

  const result = await projects.savedViews.create(
    auth.orgId,
    {
      ...details,
      subjectType: 'report',
      scopeType: 'tenant',
      filters: checked.data,
      display: { view, pinned: false },
    },
    auth.actor
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data }, { status: 201 })
}
