import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { issueTemplateScheduleInputSchema } from '@876/projects/contracts'
import { z } from 'zod'
import { issueTemplateFailure } from '@/lib/api/issue-templates'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'
type Context = { params: Promise<{ projectId: string; templateId: string }> }

export async function GET(_request: Request, context: Context) {
  const auth = await requireApiAccess({
    module: ['projects', 'issues'],
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { projectId, templateId } = await context.params
  const result = await projects.issueTemplates.listSchedules(
    auth.orgId,
    projectId,
    templateId
  )
  if (result.error)
    return issueTemplateFailure(result.error, 'Schedules could not be loaded.')
  return apiJson({ data: result.data })
}

export async function POST(request: Request, context: Context) {
  const auth = await requireApiAccess({
    module: ['projects', 'issues'],
    permission: 'issues.create',
  })
  if (auth.response) return auth.response
  const input = issueTemplateScheduleInputSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!input.success)
    return apiJson(
      { error: 'Enter a title, cadence and first run time.' },
      { status: 422 }
    )
  const { projectId, templateId } = await context.params
  const result = await projects.issueTemplates.createSchedule(
    auth.orgId,
    projectId,
    templateId,
    input.data
  )
  if (result.error)
    return issueTemplateFailure(
      result.error,
      'The schedule could not be created.'
    )
  return apiJson({ data: result.data }, { status: 201 })
}

export async function PATCH(request: Request, context: Context) {
  const auth = await requireApiAccess({
    module: ['projects', 'issues'],
    permission: 'issues.create',
  })
  if (auth.response) return auth.response
  const input = z
    .strictObject({ scheduleId: z.string().trim().min(1) })
    .safeParse(await request.json().catch(() => null))
  if (!input.success)
    return apiJson({ error: 'Select a schedule to pause.' }, { status: 422 })
  const { projectId, templateId } = await context.params
  const result = await projects.issueTemplates.pauseSchedule(
    auth.orgId,
    projectId,
    templateId,
    input.data.scheduleId
  )
  if (result.error)
    return issueTemplateFailure(
      result.error,
      'The schedule could not be paused.'
    )
  return apiJson({ data: result.data })
}
