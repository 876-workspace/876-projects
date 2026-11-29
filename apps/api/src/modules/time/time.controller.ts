import type { Request, Response } from 'express'

import {
  sendProjectsError,
  sendProjectsList,
  sendProjectsResult,
} from '../../http/result.js'
import {
  getRequestProjectAccessScope,
  resolveProjectActor,
  resolveProjectScope,
  sendAccessFailure,
} from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
import * as repository from './time.repository.js'
import * as service from './time.service.js'
import { computeTotals } from './time.serializers.js'
import {
  approveTimesheetBodySchema,
  createTimeEntryBodySchema,
  createTimesheetBodySchema,
  currentTimerQuerySchema,
  deleteTimeEntryQuerySchema,
  listTimeEntriesQuerySchema,
  listTimesheetsQuerySchema,
  organizationParamsSchema,
  recallTimesheetBodySchema,
  rejectTimesheetBodySchema,
  startTimerBodySchema,
  stopTimerBodySchema,
  submitTimesheetBodySchema,
  timeEntryParamsSchema,
  timeSummaryQuerySchema,
  timesheetParamsSchema,
  updateTimeEntryBodySchema,
} from './time.schemas.js'

async function checkProjectAccessInline(
  req: Request,
  res: Response,
  organizationId: string,
  projectId: string,
  access: 'read' | 'write',
  notFoundCode?: import('../../http/errors.js').ProjectsErrorCode
): Promise<boolean> {
  try {
    const actor = await resolveProjectActor(req, res)
    const checked = await resolveProjectScope(
      organizationId,
      projectId,
      actor,
      access,
      notFoundCode ? { notFoundCode } : {}
    )
    if (checked.error) {
      sendProjectsResult(res, { data: null, error: checked.error })
      return false
    }
    return true
  } catch (error) {
    if (sendAccessFailure(res, error)) return false
    throw error
  }
}

export async function listTimeEntries(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = listTimeEntriesQuerySchema.parse(req.query)
  const scope = getRequestProjectAccessScope(res)
  if (scope && !scope.unrestricted && query.projectId) {
    if (
      !(await checkProjectAccessInline(
        req,
        res,
        params.organizationId,
        query.projectId,
        'read'
      ))
    )
      return
  }
  const result = await service.listTimeEntries(params.organizationId, query)
  if (result.error === null && scope && !scope.unrestricted) {
    result.data = result.data.filter((entry) =>
      scope.readableIds.has(entry.projectId)
    )
  }
  return sendProjectsList(
    res,
    result,
    `/v1/organizations/${params.organizationId}/time-entries`
  )
}

export async function createTimeEntry(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = createTimeEntryBodySchema.parse(req.body)
  if (
    !(await checkProjectAccessInline(
      req,
      res,
      params.organizationId,
      body.projectId,
      'write'
    ))
  )
    return
  return sendProjectsResult(
    res,
    await service.createTimeEntry(params.organizationId, body),
    201
  )
}

export async function retrieveTimeEntry(req: Request, res: Response) {
  const params = timeEntryParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.retrieveTimeEntry(params.organizationId, params.timeEntryId)
  )
}

export async function updateTimeEntry(req: Request, res: Response) {
  const params = timeEntryParamsSchema.parse(req.params)
  const body = updateTimeEntryBodySchema.parse(req.body)
  if (body.projectId) {
    if (
      !(await checkProjectAccessInline(
        req,
        res,
        params.organizationId,
        body.projectId,
        'write'
      ))
    )
      return
  }
  return sendProjectsResult(
    res,
    await service.updateTimeEntry(
      params.organizationId,
      params.timeEntryId,
      body
    )
  )
}

export async function removeTimeEntry(req: Request, res: Response) {
  const params = timeEntryParamsSchema.parse(req.params)
  const query = deleteTimeEntryQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await service.removeTimeEntry(
      params.organizationId,
      params.timeEntryId,
      query.userId
    )
  )
}

export async function startTimer(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = startTimerBodySchema.parse(req.body)
  if (
    !(await checkProjectAccessInline(
      req,
      res,
      params.organizationId,
      body.projectId,
      'write'
    ))
  )
    return
  return sendProjectsResult(
    res,
    await service.startTimer(params.organizationId, body),
    201
  )
}

export async function stopTimer(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = stopTimerBodySchema.parse(req.body)
  const scope = getRequestProjectAccessScope(res)
  if (scope && !scope.unrestricted) {
    const tenant = await tenants.resolveTenant(params.organizationId)
    if (tenant) {
      const running = await repository.retrieveRunningEntry(
        tenant.id,
        body.userId
      )
      if (running) {
        if (
          !(await checkProjectAccessInline(
            req,
            res,
            params.organizationId,
            running.projectId,
            'write',
            'projects/timer-not-found'
          ))
        )
          return
      }
    }
  }
  return sendProjectsResult(
    res,
    await service.stopTimer(params.organizationId, body)
  )
}

export async function currentTimer(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = currentTimerQuerySchema.parse(req.query)
  const result = await service.currentTimer(params.organizationId, query.userId)
  const scope = getRequestProjectAccessScope(res)
  if (
    result.error === null &&
    result.data !== null &&
    scope &&
    !scope.unrestricted &&
    !scope.readableIds.has(result.data.projectId)
  ) {
    result.data = null
  }
  return sendProjectsResult(res, result)
}

export async function listTimesheets(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = listTimesheetsQuerySchema.parse(req.query)
  return sendProjectsList(
    res,
    await service.listTimesheets(params.organizationId, query),
    `/v1/organizations/${params.organizationId}/timesheets`
  )
}

export async function createTimesheet(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = createTimesheetBodySchema.parse(req.body)
  const scope = getRequestProjectAccessScope(res)
  if (scope && !scope.unrestricted && body.entryIds?.length) {
    const tenant = await tenants.resolveTenant(params.organizationId)
    if (tenant) {
      for (const entryId of body.entryIds) {
        const entry = await repository.retrieveTimeEntry(tenant.id, entryId)
        if (entry && !scope.writableIds.has(entry.projectId)) {
          return sendProjectsError(
            res,
            scope.readableIds.has(entry.projectId)
              ? 'projects/forbidden'
              : 'projects/time-entry-not-found'
          )
        }
      }
    }
  }
  const result = await service.createTimesheet(params.organizationId, body)
  if (result.error === null && scope && !scope.unrestricted) {
    const visible = result.data.entries.filter((entry) =>
      scope.readableIds.has(entry.projectId)
    )
    result.data = {
      ...result.data,
      entries: visible,
      totals: computeTotals(visible),
    }
  }
  return sendProjectsResult(res, result, 201)
}

export async function retrieveTimesheet(req: Request, res: Response) {
  const params = timesheetParamsSchema.parse(req.params)
  const result = await service.retrieveTimesheet(
    params.organizationId,
    params.timesheetId
  )
  const scope = getRequestProjectAccessScope(res)
  if (result.error === null && scope && !scope.unrestricted) {
    const visible = result.data.entries.filter((entry) =>
      scope.readableIds.has(entry.projectId)
    )
    result.data = {
      ...result.data,
      entries: visible,
      totals: computeTotals(visible),
    }
  }
  return sendProjectsResult(res, result)
}

export async function submitTimesheet(req: Request, res: Response) {
  const params = timesheetParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.submitTimesheet(
      params.organizationId,
      params.timesheetId,
      submitTimesheetBodySchema.parse(req.body)
    )
  )
}

export async function approveTimesheet(req: Request, res: Response) {
  const params = timesheetParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.approveTimesheet(
      params.organizationId,
      params.timesheetId,
      approveTimesheetBodySchema.parse(req.body)
    )
  )
}

export async function rejectTimesheet(req: Request, res: Response) {
  const params = timesheetParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.rejectTimesheet(
      params.organizationId,
      params.timesheetId,
      rejectTimesheetBodySchema.parse(req.body)
    )
  )
}

export async function recallTimesheet(req: Request, res: Response) {
  const params = timesheetParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.recallTimesheet(
      params.organizationId,
      params.timesheetId,
      recallTimesheetBodySchema.parse(req.body)
    )
  )
}

export async function listTimesheetEvents(req: Request, res: Response) {
  const params = timesheetParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.listTimesheetEvents(
      params.organizationId,
      params.timesheetId
    ),
    `/v1/organizations/${params.organizationId}/timesheets/${params.timesheetId}/events`
  )
}

export async function getTimeSummary(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = timeSummaryQuerySchema.parse(req.query)
  const scope = getRequestProjectAccessScope(res)
  if (scope && !scope.unrestricted && query.projectId) {
    if (
      !(await checkProjectAccessInline(
        req,
        res,
        params.organizationId,
        query.projectId,
        'read'
      ))
    )
      return
  }
  return sendProjectsResult(
    res,
    await service.getTimeSummary(
      params.organizationId,
      query,
      scope && !scope.unrestricted ? scope.readableIds : undefined
    )
  )
}
