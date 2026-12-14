import { issueTemplateScheduleInputSchema } from '@876/projects/contracts'
import type { Request, Response } from 'express'
import { z } from 'zod'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import { getSessionPrincipal } from '../../http/session-auth.js'
import {
  resolveProjectActor,
  resolveProjectScope,
} from '../software/project-access.js'
import {
  addSchedule,
  listSchedules,
  nowSeconds,
  pauseSchedule,
  validStart,
} from './issue-template-schedule.service.js'

const paramsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  projectId: z.string().trim().min(1),
  templateId: z.string().trim().min(1),
  scheduleId: z.string().trim().min(1).optional(),
})

async function access(req: Request, res: Response, mode: 'read' | 'write') {
  const params = paramsSchema.parse(req.params)
  const session = getSessionPrincipal(res)
  const required = mode === 'write' ? 'issues.create' : 'projects.view'
  if (
    !session ||
    session.organizationId !== params.organizationId ||
    !session.permissions.includes(required)
  ) {
    sendProjectsError(res, 'projects/forbidden')
    return null
  }
  const actor = await resolveProjectActor(req, res)
  if (actor.kind !== 'person' || actor.userId !== session.userId) {
    sendProjectsError(res, 'projects/forbidden')
    return null
  }
  const checked = await resolveProjectScope(
    params.organizationId,
    params.projectId,
    actor,
    mode
  )
  if (checked.error) {
    sendProjectsResult(res, { data: null, error: checked.error })
    return null
  }
  const { tenantId, projectId } = checked.scope
  return {
    params,
    scope: { tenantId, projectId, templateId: params.templateId },
    userId: session.userId,
  }
}

export async function list(req: Request, res: Response) {
  const ctx = await access(req, res, 'read')
  if (!ctx) return
  return sendProjectsResult(res, {
    data: await listSchedules(ctx.scope, ctx.userId),
    error: null,
  })
}

export async function create(req: Request, res: Response) {
  const ctx = await access(req, res, 'write')
  if (!ctx) return
  const input = issueTemplateScheduleInputSchema.parse(req.body)
  if (!validStart(input.firstRunAt, nowSeconds()))
    return sendProjectsError(res, 'projects/invalid-request', {
      param: 'firstRunAt',
    })
  const result = await addSchedule(ctx.scope, ctx.userId, input)
  if (result === 'template-unavailable')
    return sendProjectsError(res, 'projects/template-not-found')
  if (result === 'invalid-title')
    return sendProjectsError(res, 'projects/invalid-request', {
      param: 'title',
    })
  return sendProjectsResult(res, { data: result, error: null }, 201)
}

export async function pause(req: Request, res: Response) {
  const ctx = await access(req, res, 'write')
  if (!ctx) return
  if (
    !ctx.params.scheduleId ||
    !(await pauseSchedule(ctx.scope, ctx.params.scheduleId, ctx.userId))
  )
    return sendProjectsError(res, 'projects/not-found')
  return sendProjectsResult(res, { data: { paused: true }, error: null })
}
