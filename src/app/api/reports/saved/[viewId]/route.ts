import 'server-only'

import {
  checkSavedReportSpec,
  savedReportDisplaySchema,
  savedReportSpecSchema,
} from '@876/projects/reports'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'

import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { reportUnavailableReason } from '@/features/reports/report-access'
import { requireReportActor } from '@/features/reports/saved/api-access'
import { projects } from '@/lib/clients/projects'

type Context = { params: Promise<{ viewId: string }> }

const bodySchema = z.strictObject({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  visibility: z.enum(['personal', 'shared']).optional(),
  view: z.enum(['table', 'chart']).optional(),
  spec: savedReportSpecSchema.optional(),
})

type Actor = Extract<
  Awaited<ReturnType<typeof requireReportActor>>,
  { response: null }
>

/** These routes change saved reports only, never other saved views or pins. */
async function savedReport(auth: Actor, viewId: string) {
  const found = await projects.savedViews.retrieve(
    auth.orgId,
    viewId,
    auth.actor
  )
  if (found.error) return { response: projectsFailure(found.error) }
  const display = savedReportDisplaySchema.safeParse(found.data.display)
  if (
    found.data.subjectType !== 'report' ||
    !display.success ||
    display.data.pinOf
  )
    return {
      response: apiJson(
        { error: 'That saved report was not found.' },
        { status: 404 }
      ),
    }
  return { response: null, display: display.data }
}

/** Renames a saved report or replaces its query. The service allows its owner. */
export async function PATCH(request: Request, { params }: Context) {
  const auth = await requireReportActor()
  if (auth.response !== null) return auth.response
  const body = bodySchema.safeParse(await request.json().catch(() => null))
  if (!body.success)
    return apiJson({ error: 'Enter a valid change.' }, { status: 422 })
  const { spec, view, ...details } = body.data
  if (spec) {
    const checked = checkSavedReportSpec(spec)
    if (checked.error !== null)
      return apiJson({ error: checked.error }, { status: 422 })
    const reason = reportUnavailableReason(auth.access, checked.definition)
    if (reason) return apiJson({ error: reason }, { status: 403 })
  }

  const { viewId } = await params
  const existing = await savedReport(auth, viewId)
  if (existing.response !== null) return existing.response
  const result = await projects.savedViews.update(
    auth.orgId,
    viewId,
    {
      ...details,
      ...(spec ? { filters: spec } : {}),
      ...(view ? { display: { ...existing.display, view } } : {}),
    },
    auth.actor
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}

export async function DELETE(_request: Request, { params }: Context) {
  const auth = await requireReportActor()
  if (auth.response !== null) return auth.response
  const { viewId } = await params
  const existing = await savedReport(auth, viewId)
  if (existing.response !== null) return existing.response
  const result = await projects.savedViews.delete(
    auth.orgId,
    viewId,
    auth.actor
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}
