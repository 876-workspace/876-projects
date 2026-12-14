import { requireWorkspaceExport } from '../tenants/export-policy.js'
import type { Request, Response } from 'express'

import { prisma } from '../../db/index.js'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import {
  canReadSharedScope,
  canWriteSharedScope,
  getRequestProjectAccessScope,
  requestProjectListScope,
  resolveProjectActor,
  resolveProjectScope,
  sendAccessFailure,
} from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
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

async function guardImportJob(
  req: Request,
  res: Response,
  orgId: string,
  jobId: string,
  access: 'read' | 'write'
): Promise<boolean> {
  const scope = getRequestProjectAccessScope(res)
  if (!scope || scope.unrestricted) return true
  const tenant = await tenants.resolveTenant(orgId)
  if (!tenant) {
    sendProjectsError(res, 'projects/tenant-not-found')
    return false
  }
  const job = await prisma.importJob.findFirst({
    where: { tenantId: tenant.id, id: jobId },
    select: { projectId: true },
  })
  if (!job) {
    sendProjectsError(res, 'projects/import-job-not-found')
    return false
  }
  let actor
  try {
    actor = await resolveProjectActor(req, res, tenant.id)
  } catch (error) {
    if (sendAccessFailure(res, error)) return false
    throw error
  }
  if (job.projectId) {
    const checked = await resolveProjectScope(
      orgId,
      job.projectId,
      actor,
      access,
      { notFoundCode: 'projects/import-job-not-found' }
    )
    if (checked.error) {
      sendProjectsResult(res, { data: null, error: checked.error })
      return false
    }
    return true
  }
  if (access === 'read') {
    if (!canReadSharedScope(actor)) {
      sendProjectsError(res, 'projects/import-job-not-found')
      return false
    }
    return true
  }
  const shared = await canWriteSharedScope(tenant.id, actor)
  if (!shared.ok) {
    sendProjectsResult(res, { data: null, error: shared.error })
    return false
  }
  return true
}

async function guardImportProjectWrite(
  req: Request,
  res: Response,
  orgId: string,
  projectId: string | null | undefined
): Promise<boolean> {
  const scope = getRequestProjectAccessScope(res)
  if (!scope || scope.unrestricted) return true
  let actor
  try {
    actor = await resolveProjectActor(req, res)
  } catch (error) {
    if (sendAccessFailure(res, error)) return false
    throw error
  }
  if (projectId) {
    const checked = await resolveProjectScope(orgId, projectId, actor, 'write')
    if (checked.error) {
      sendProjectsResult(res, { data: null, error: checked.error })
      return false
    }
    return true
  }
  const tenant = await tenants.resolveTenant(orgId)
  if (!tenant) {
    sendProjectsError(res, 'projects/tenant-not-found')
    return false
  }
  const shared = await canWriteSharedScope(tenant.id, actor)
  if (!shared.ok) {
    sendProjectsResult(res, { data: null, error: shared.error })
    return false
  }
  return true
}

export async function createJob(req: Request, res: Response) {
  const orgId = organizationId(req)
  const body = createImportJobBodySchema.parse(req.body)
  if (!(await guardImportProjectWrite(req, res, orgId, body.projectId))) return
  return sendProjectsResult(
    res,
    await service.createJob(orgId, body),
    201
  )
}

export async function listJobs(req: Request, res: Response) {
  const orgId = organizationId(req)
  const query = listImportJobsQuerySchema.parse(req.query)
  let listScope
  try {
    listScope = await requestProjectListScope(req, res)
  } catch (error) {
    if (sendAccessFailure(res, error)) return
    throw error
  }
  const result = await service.listJobs(orgId, query, listScope)
  if (result.error !== null) return sendProjectsResult(res, result)
  const items = result.data
  return res.json({
    data: {
      object: 'list',
      data: items,
      has_more: false,
      total_count: items.length,
      url: `/v1/organizations/${orgId}/import-jobs`,
    },
    error: null,
  })
}

export async function retrieveJob(req: Request, res: Response) {
  const orgId = organizationId(req)
  const params = importJobParamsSchema.parse(req.params)
  if (!(await guardImportJob(req, res, orgId, params.id, 'read'))) return
  return sendProjectsResult(
    res,
    await service.retrieveJob(orgId, params.id)
  )
}

export async function listJobRows(req: Request, res: Response) {
  const orgId = organizationId(req)
  const params = importJobParamsSchema.parse(req.params)
  if (!(await guardImportJob(req, res, orgId, params.id, 'read'))) return
  const result = await service.listJobRows(orgId, params.id)
  if (result.error !== null) return sendProjectsResult(res, result)
  return res.json({
    data: {
      object: 'list',
      data: result.data,
      has_more: false,
      total_count: result.data.length,
      url: `/v1/organizations/${orgId}/import-jobs/${params.id}/rows`,
    },
    error: null,
  })
}

export async function commitJob(req: Request, res: Response) {
  const orgId = organizationId(req)
  const params = importJobParamsSchema.parse(req.params)
  if (!(await guardImportJob(req, res, orgId, params.id, 'write'))) return
  return sendProjectsResult(
    res,
    await service.commitJob(orgId, params.id)
  )
}

export async function startGitHubImportJob(req: Request, res: Response) {
  const orgId = organizationId(req)
  const body = startGitHubImportBodySchema.parse(req.body)
  if (!(await guardImportProjectWrite(req, res, orgId, body.projectId))) return
  return sendProjectsResult(
    res,
    await startGitHubImport(orgId, body),
    201
  )
}

export async function resumeGitHubImportJob(req: Request, res: Response) {
  const orgId = organizationId(req)
  const params = importJobParamsSchema.parse(req.params)
  if (!(await guardImportJob(req, res, orgId, params.id, 'write'))) return
  return sendProjectsResult(
    res,
    await resumeGitHubImport(orgId, params.id)
  )
}

/** The token is sealed by the provider and is never part of the response. */
export async function startLinearImportJob(req: Request, res: Response) {
  const orgId = organizationId(req)
  const body = startLinearImportBodySchema.parse(req.body)
  if (!(await guardImportProjectWrite(req, res, orgId, body.projectId))) return
  return sendProjectsResult(
    res,
    await startLinearImport(orgId, body),
    201
  )
}

export async function resumeLinearImportJob(req: Request, res: Response) {
  const orgId = organizationId(req)
  const params = importJobParamsSchema.parse(req.params)
  if (!(await guardImportJob(req, res, orgId, params.id, 'write'))) return
  return sendProjectsResult(
    res,
    await resumeLinearImport(orgId, params.id)
  )
}

export async function listLinearJobPeople(req: Request, res: Response) {
  const orgId = organizationId(req)
  const params = linearJobParamsSchema.parse(req.params)
  if (!(await guardImportJob(req, res, orgId, params.id, 'read'))) return
  return sendProjectsResult(
    res,
    await listLinearPeople(orgId, params.id)
  )
}

export async function mapLinearJobPerson(req: Request, res: Response) {
  const orgId = organizationId(req)
  const params = linearPersonParamsSchema.parse(req.params)
  const body = linearPersonMappingBodySchema.parse(req.body)
  if (!(await guardImportJob(req, res, orgId, params.id, 'write'))) return
  return sendProjectsResult(
    res,
    await setLinearPersonMapping(
      orgId,
      params.id,
      params.linearId,
      body.userId
    )
  )
}

/** JSON as the usual envelope; CSV as a download. */
export async function retrieveLinearJobReport(req: Request, res: Response) {
  const orgId = organizationId(req)
  const params = linearJobParamsSchema.parse(req.params)
  const query = linearReportQuerySchema.parse(req.query)
  if (!(await guardImportJob(req, res, orgId, params.id, 'read'))) return
  if (query.format === 'csv' && !(await requireWorkspaceExport(req, res, orgId))) return
  const result = await retrieveLinearReport(orgId, params.id)
  if (result.error !== null || query.format === 'json')
    return sendProjectsResult(res, result)
  res.setHeader('content-type', 'text/csv; charset=utf-8')
  res.setHeader(
    'content-disposition',
    `attachment; filename="linear-import-${params.id}.csv"`
  )
  return res.send(reportToCsv(result.data))
}
