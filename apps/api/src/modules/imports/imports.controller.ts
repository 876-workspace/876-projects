import type { Request, Response } from 'express'

import { sendProjectsResult } from '../../http/result.js'
import {
  resumeGitHubImport,
  startGitHubImport,
} from './github-import-provider.js'
import {
  resumeLinearImport,
  startLinearImport,
} from './linear-import-provider.js'
import {
  listLinearPeople,
  setLinearPersonMapping,
} from './linear-people.js'
import { reportToCsv, retrieveLinearReport } from './linear-report.js'
import * as service from './imports.service.js'
import {
  createImportJobBodySchema,
  importJobParamsSchema,
  linearJobParamsSchema,
  linearPersonMappingBodySchema,
  linearPersonParamsSchema,
  linearReportQuerySchema,
  listImportJobsQuerySchema,
  startGitHubImportBodySchema,
  startLinearImportBodySchema,
} from './imports.schemas.js'

function organizationId(req: Request): string {
  return String(req.params.organizationId ?? '')
}

export async function createJob(req: Request, res: Response) {
  const body = createImportJobBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.createJob(organizationId(req), body),
    201
  )
}

export async function listJobs(req: Request, res: Response) {
  const query = listImportJobsQuerySchema.parse(req.query)
  const result = await service.listJobs(organizationId(req), query)
  if (result.error !== null) return sendProjectsResult(res, result)
  return res.json({
    data: {
      object: 'list',
      data: result.data,
      has_more: false,
      total_count: result.data.length,
      url: `/v1/organizations/${organizationId(req)}/import-jobs`,
    },
    error: null,
  })
}

export async function retrieveJob(req: Request, res: Response) {
  const params = importJobParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.retrieveJob(organizationId(req), params.id)
  )
}

export async function listJobRows(req: Request, res: Response) {
  const params = importJobParamsSchema.parse(req.params)
  const result = await service.listJobRows(organizationId(req), params.id)
  if (result.error !== null) return sendProjectsResult(res, result)
  return res.json({
    data: {
      object: 'list',
      data: result.data,
      has_more: false,
      total_count: result.data.length,
      url: `/v1/organizations/${organizationId(req)}/import-jobs/${params.id}/rows`,
    },
    error: null,
  })
}

export async function commitJob(req: Request, res: Response) {
  const params = importJobParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.commitJob(organizationId(req), params.id)
  )
}

export async function startGitHubImportJob(req: Request, res: Response) {
  const body = startGitHubImportBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await startGitHubImport(organizationId(req), body),
    201
  )
}

export async function resumeGitHubImportJob(req: Request, res: Response) {
  const params = importJobParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await resumeGitHubImport(organizationId(req), params.id)
  )
}

/** The token is sealed by the provider and is never part of the response. */
export async function startLinearImportJob(req: Request, res: Response) {
  const body = startLinearImportBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await startLinearImport(organizationId(req), body),
    201
  )
}

export async function resumeLinearImportJob(req: Request, res: Response) {
  const params = importJobParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await resumeLinearImport(organizationId(req), params.id)
  )
}

export async function listLinearJobPeople(req: Request, res: Response) {
  const params = linearJobParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await listLinearPeople(organizationId(req), params.id)
  )
}

export async function mapLinearJobPerson(req: Request, res: Response) {
  const params = linearPersonParamsSchema.parse(req.params)
  const body = linearPersonMappingBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await setLinearPersonMapping(
      organizationId(req),
      params.id,
      params.linearId,
      body.userId
    )
  )
}

/** JSON as the usual envelope; CSV as a download. */
export async function retrieveLinearJobReport(req: Request, res: Response) {
  const params = linearJobParamsSchema.parse(req.params)
  const query = linearReportQuerySchema.parse(req.query)
  const result = await retrieveLinearReport(organizationId(req), params.id)
  if (result.error !== null || query.format === 'json')
    return sendProjectsResult(res, result)
  res.setHeader('content-type', 'text/csv; charset=utf-8')
  res.setHeader(
    'content-disposition',
    `attachment; filename="linear-import-${params.id}.csv"`
  )
  return res.send(reportToCsv(result.data))
}
