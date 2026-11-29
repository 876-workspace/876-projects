import type { Request, Response } from 'express'

import { sendProjectsList, sendProjectsResult } from '../../http/result.js'
import {
  getRequestProjectAccessScope,
  resolveProjectActor,
  resolveProjectScope,
} from '../software/project-access.js'
import * as service from './reports.service.js'
import type { ReportReadAccess } from './reports.repository.js'
import * as deliveryReportService from './delivery-report.service.js'
import {
  toCsv,
  budgetVarianceReportToCsv,
  deliveryReportToCsv,
  healthReportToCsv,
  timeReportToCsv,
  workloadReportToCsv,
  workReportToCsv,
} from './reports.serializers.js'
import {
  aiDeliveryReportQuerySchema,
  aiDeliveryUsageParamsSchema,
  budgetVarianceQuerySchema,
  capacityParamsSchema,
  createCapacityBodySchema,
  deliveryReportQuerySchema,
  healthReportQuerySchema,
  listCapacitiesQuerySchema,
  organizationParamsSchema,
  timeReportQuerySchema,
  updateCapacityBodySchema,
  workloadQuerySchema,
  workReportQuerySchema,
} from './reports.schemas.js'

function wantsCsv(query: { format?: string }): boolean {
  return query.format === 'csv'
}

function readableProjectIds(res: Response): string[] | undefined {
  const scope = getRequestProjectAccessScope(res)
  return scope && !scope.unrestricted ? [...scope.readableIds] : undefined
}

async function ensureRequestedProjectReadable(
  req: Request,
  res: Response,
  organizationId: string,
  projectId: string | undefined
): Promise<boolean> {
  if (!projectId) return true
  const scope = getRequestProjectAccessScope(res)
  if (!scope || scope.unrestricted) return true
  const actor = await resolveProjectActor(req, res)
  const resolved = await resolveProjectScope(
    organizationId,
    projectId,
    actor,
    'read'
  )
  if (resolved.error) {
    sendProjectsResult(res, { data: null, error: resolved.error })
    return false
  }
  return true
}

function reportReadAccess(res: Response): ReportReadAccess | undefined {
  const context = (res.locals as Record<string, unknown>).issueTeamAccess as
    | { readableTeamIds?: string[] }
    | undefined
  const projects = readableProjectIds(res)
  const teams = context?.readableTeamIds
  if (projects === undefined && teams === undefined) return undefined
  return {
    ...(projects !== undefined ? { readableProjectIds: projects } : {}),
    ...(teams !== undefined ? { readableTeamIds: teams } : {}),
  }
}

export async function getAiResults(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = aiDeliveryReportQuerySchema.parse(req.query)
  if (
    !(await ensureRequestedProjectReadable(
      req,
      res,
      params.organizationId,
      query.projectId
    ))
  )
    return
  const projectScope = readableProjectIds(res)
  const result =
    projectScope !== undefined
      ? await service.getAiResults(params.organizationId, query, projectScope)
      : await service.getAiResults(params.organizationId, query)
  if (wantsCsv(query) && !result.error) {
    const headers = [
      'modelKey',
      'harnessKey',
      'routeKey',
      'role',
      'status',
      'result',
      'accepted',
      'count',
    ] as const
    const rows = (['executions', 'reports'] as const).flatMap((subject) =>
      result.data[subject].map((row) => [
        subject,
        ...headers.map((key) =>
          typeof row[key] === 'boolean' ? String(row[key]) : row[key]
        ),
      ])
    )
    return res.type('text/csv').send(toCsv(['subject', ...headers], rows))
  }
  return sendProjectsResult(res, result)
}

export async function getAiOverview(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = aiDeliveryReportQuerySchema.parse(req.query)
  if (
    !(await ensureRequestedProjectReadable(
      req,
      res,
      params.organizationId,
      query.projectId
    ))
  )
    return
  const projectScope = readableProjectIds(res)
  const result =
    projectScope !== undefined
      ? await service.getAiOverview(params.organizationId, query, projectScope)
      : await service.getAiOverview(params.organizationId, query)
  if (wantsCsv(query) && !result.error)
    return res
      .type('text/csv')
      .send(toCsv(['metric', 'count'], Object.entries(result.data.totals)))
  return sendProjectsResult(res, result)
}

export async function getAiUsage(req: Request, res: Response) {
  const params = aiDeliveryUsageParamsSchema.parse(req.params)
  const query = aiDeliveryReportQuerySchema.parse(req.query)
  if (
    !(await ensureRequestedProjectReadable(
      req,
      res,
      params.organizationId,
      query.projectId
    ))
  )
    return
  const projectScope = readableProjectIds(res)
  const result =
    projectScope !== undefined
      ? await service.getAiUsage(
          params.organizationId,
          query,
          params.dimension,
          projectScope
        )
      : await service.getAiUsage(params.organizationId, query, params.dimension)
  if (wantsCsv(query) && !result.error) {
    const rows = result.data.rows
    const headers = [
      'key',
      'label',
      'executions',
      'orchestrator',
      'implementer',
      'reviewer',
      'researcher',
      'verifier',
      'completed',
      'failed',
      'finalReports',
      'averageDurationMs',
      'distinctRuns',
      'distinctIssues',
    ] as const
    return res.type('text/csv').send(
      toCsv(
        [...headers],
        rows.map((row) => headers.map((key) => row[key]))
      )
    )
  }
  return sendProjectsResult(res, result)
}

export async function getAiOrchestration(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = aiDeliveryReportQuerySchema.parse(req.query)
  if (
    !(await ensureRequestedProjectReadable(
      req,
      res,
      params.organizationId,
      query.projectId
    ))
  )
    return
  const projectScope = readableProjectIds(res)
  const result =
    projectScope !== undefined
      ? await service.getAiOrchestration(
          params.organizationId,
          query,
          projectScope
        )
      : await service.getAiOrchestration(params.organizationId, query)
  if (wantsCsv(query) && !result.error) {
    const rows: Array<Array<string | number | null>> = Object.entries(
      result.data.totals
    ).map(([key, value]) => ['total', key, key, value])
    for (const [dimension, entries] of [
      ['model', result.data.models],
      ['harness', result.data.harnesses],
    ] as const)
      for (const entry of entries)
        rows.push([dimension, entry.key, entry.label, entry.executions])
    return res
      .type('text/csv')
      .send(toCsv(['section', 'key', 'label', 'count'], rows))
  }
  return sendProjectsResult(res, result)
}

export async function getAiRetries(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = aiDeliveryReportQuerySchema.parse(req.query)
  if (
    !(await ensureRequestedProjectReadable(
      req,
      res,
      params.organizationId,
      query.projectId
    ))
  )
    return
  const projectScope = readableProjectIds(res)
  const result =
    projectScope !== undefined
      ? await service.getAiRetries(params.organizationId, query, projectScope)
      : await service.getAiRetries(params.organizationId, query)
  if (wantsCsv(query) && !result.error) {
    const headers = [
      'modelKey',
      'harnessKey',
      'executions',
      'retryExecutions',
      'quotaExhausted',
      'failed',
      'killed',
    ] as const
    return res.type('text/csv').send(
      toCsv(
        [...headers],
        result.data.rows.map((row) => headers.map((key) => row[key]))
      )
    )
  }
  return sendProjectsResult(res, result)
}

export async function getWorkReport(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = workReportQuerySchema.parse(req.query)
  if (
    !(await ensureRequestedProjectReadable(
      req,
      res,
      params.organizationId,
      query.projectId
    ))
  )
    return
  const result = await service.getWorkReport(
    params.organizationId,
    query,
    reportReadAccess(res)
  )
  if (wantsCsv(query)) {
    if (result.error !== null) return sendProjectsResult(res, result)
    return res.status(200).type('text/csv').send(workReportToCsv(result.data))
  }
  return sendProjectsResult(res, result)
}

export async function getHealthReport(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = healthReportQuerySchema.parse(req.query)
  const result = await service.getHealthReport(
    params.organizationId,
    reportReadAccess(res)
  )
  if (wantsCsv(query)) {
    if (result.error !== null) return sendProjectsResult(res, result)
    return res.status(200).type('text/csv').send(healthReportToCsv(result.data))
  }
  return sendProjectsResult(res, result)
}

export async function getTimeReport(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = timeReportQuerySchema.parse(req.query)
  if (
    !(await ensureRequestedProjectReadable(
      req,
      res,
      params.organizationId,
      query.projectId
    ))
  )
    return
  const result = await service.getTimeReport(
    params.organizationId,
    query,
    reportReadAccess(res)
  )
  if (wantsCsv(query)) {
    if (result.error !== null) return sendProjectsResult(res, result)
    return res.status(200).type('text/csv').send(timeReportToCsv(result.data))
  }
  return sendProjectsResult(res, result)
}

export async function getBudgetVarianceReport(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = budgetVarianceQuerySchema.parse(req.query)
  const result = await service.getBudgetVarianceReport(
    params.organizationId,
    query,
    reportReadAccess(res)
  )
  if (wantsCsv(query)) {
    if (result.error !== null) return sendProjectsResult(res, result)
    return res
      .status(200)
      .type('text/csv')
      .send(budgetVarianceReportToCsv(result.data))
  }
  return sendProjectsResult(res, result)
}

export async function getWorkloadReport(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = workloadQuerySchema.parse(req.query)
  const result = await service.getWorkloadReport(
    params.organizationId,
    query,
    reportReadAccess(res)
  )
  if (wantsCsv(query)) {
    if (result.error !== null) return sendProjectsResult(res, result)
    return res
      .status(200)
      .type('text/csv')
      .send(workloadReportToCsv(result.data))
  }
  return sendProjectsResult(res, result)
}

export async function getDeliveryReport(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = deliveryReportQuerySchema.parse(req.query)
  if (
    !(await ensureRequestedProjectReadable(
      req,
      res,
      params.organizationId,
      query.projectId
    ))
  )
    return
  const result = await deliveryReportService.getDeliveryReport(
    params.organizationId,
    query,
    reportReadAccess(res)
  )
  if (wantsCsv(query)) {
    if (result.error !== null) return sendProjectsResult(res, result)
    return res
      .status(200)
      .type('text/csv')
      .send(deliveryReportToCsv(result.data))
  }
  return sendProjectsResult(res, result)
}

export async function listCapacities(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = listCapacitiesQuerySchema.parse(req.query)
  return sendProjectsList(
    res,
    await service.listCapacities(params.organizationId, query),
    `/v1/organizations/${params.organizationId}/capacity`
  )
}

export async function createCapacity(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.createCapacity(
      params.organizationId,
      createCapacityBodySchema.parse(req.body)
    ),
    201
  )
}

export async function updateCapacity(req: Request, res: Response) {
  const params = capacityParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.updateCapacity(
      params.organizationId,
      params.capacityId,
      updateCapacityBodySchema.parse(req.body)
    )
  )
}

export async function removeCapacity(req: Request, res: Response) {
  const params = capacityParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.removeCapacity(params.organizationId, params.capacityId)
  )
}
