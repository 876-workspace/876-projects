import type { Request, Response } from 'express'
import {
  sendProjectsError,
  sendProjectsList,
  sendProjectsResult,
} from '../../http/result.js'
import { getSessionUserId } from '../../http/session-auth.js'
import type { ProjectActor } from '../projects/project-activity.js'
import * as changeEntries from './change-entries.service.js'
import * as deployments from './deployments.service.js'
import * as unitService from './release-units.service.js'
import {
  createChangeEntryBodySchema,
  currentVersionQuerySchema,
  createReleaseBodySchema,
  createReleaseUnitBodySchema,
  listReleasesQuerySchema,
  prepareReleaseBodySchema,
  projectReleasesParamsSchema,
  recordDeploymentBodySchema,
  releaseIdParamsSchema,
  removeReleaseBodySchema,
  unitParamsSchema,
  updateReleaseBodySchema,
  updateReleaseUnitBodySchema,
} from './releases.schemas.js'
import * as service from './releases.service.js'

function actorOf(req: Request, res: Response): ProjectActor {
  const userId = getSessionUserId(res)
  if (userId) return { type: 'user', id: userId }
  const type = req.header('x-issue-actor-type')
  if (type === 'agent' || type === 'system')
    return { type, id: req.header('x-issue-actor-id')?.trim() || null }
  return { type: 'system', id: null }
}

/** Permissions the caller attests; null means a first-party service call without a user. */
function permissionsOf(req: Request): string[] | null {
  const raw = req.header('x-actor-permissions')
  return raw
    ? raw
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean)
    : null
}

function holds(req: Request, permission: string): boolean {
  const permissions = permissionsOf(req)
  return permissions === null || permissions.includes(permission)
}

export async function list(req: Request, res: Response) {
  const params = projectReleasesParamsSchema.parse(req.params)
  const query = listReleasesQuerySchema.parse(req.query)
  const result = await service.list(params.organizationId, params.projectId, query)
  if (result.error) return sendProjectsResult(res, result)
  return sendProjectsList(
    res,
    {
      data: {
        items: result.data.items,
        hasMore: result.data.hasMore,
        totalCount: result.data.totalCount,
      },
      error: null,
    },
    `/v1/organizations/${params.organizationId}/projects/${params.projectId}/releases`
  )
}

export async function create(req: Request, res: Response) {
  const params = projectReleasesParamsSchema.parse(req.params)
  const body = createReleaseBodySchema.parse(req.body)
  const actor = actorOf(req, res)
  const result = await service.create(
    params.organizationId,
    params.projectId,
    body,
    actor
  )
  return sendProjectsResult(res, result, 201)
}

export async function retrieve(req: Request, res: Response) {
  const params = releaseIdParamsSchema.parse(req.params)
  const result = await service.retrieve(
    params.organizationId,
    params.projectId,
    params.releaseId
  )
  return sendProjectsResult(res, result)
}

export async function update(req: Request, res: Response) {
  const params = releaseIdParamsSchema.parse(req.params)
  const body = updateReleaseBodySchema.parse(req.body)
  if (
    (body.status === 'released' || body.status === 'withdrawn') &&
    !holds(req, 'releases.publish')
  )
    return sendProjectsError(res, 'projects/forbidden')
  const actor = actorOf(req, res)
  const result = await service.update(
    params.organizationId,
    params.projectId,
    params.releaseId,
    body,
    actor
  )
  return sendProjectsResult(res, result)
}

export async function remove(req: Request, res: Response) {
  const params = releaseIdParamsSchema.parse(req.params)
  const body = removeReleaseBodySchema.parse(req.body)
  const actor = actorOf(req, res)
  const result = await service.remove(
    params.organizationId,
    params.projectId,
    params.releaseId,
    body.expectedRevision,
    actor
  )
  if (result.error) return sendProjectsError(res, result.error.code)
  return res.status(204).end()
}

export async function page(req: Request, res: Response) {
  const params = releaseIdParamsSchema.parse(req.params)
  const result = await service.getReleasePage(
    params.organizationId,
    params.projectId,
    params.releaseId
  )
  return sendProjectsResult(res, result)
}

export async function prepare(req: Request, res: Response) {
  const params = projectReleasesParamsSchema.parse(req.params)
  const body = prepareReleaseBodySchema.parse(req.body)
  const result = await service.prepare(
    params.organizationId,
    params.projectId,
    body,
    actorOf(req, res)
  )
  return sendProjectsResult(res, result, 201)
}

export async function listUnits(req: Request, res: Response) {
  const params = projectReleasesParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await unitService.list(params.organizationId, params.projectId)
  )
}

export async function createUnit(req: Request, res: Response) {
  const params = projectReleasesParamsSchema.parse(req.params)
  const body = createReleaseUnitBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await unitService.create(
      params.organizationId,
      params.projectId,
      body,
      actorOf(req, res)
    ),
    201
  )
}

export async function retrieveUnit(req: Request, res: Response) {
  const params = unitParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await unitService.retrieve(
      params.organizationId,
      params.projectId,
      params.unitId
    )
  )
}

export async function updateUnit(req: Request, res: Response) {
  const params = unitParamsSchema.parse(req.params)
  const body = updateReleaseUnitBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await unitService.update(
      params.organizationId,
      params.projectId,
      params.unitId,
      body,
      actorOf(req, res)
    )
  )
}

export async function pendingChanges(req: Request, res: Response) {
  const params = unitParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await changeEntries.pending(
      params.organizationId,
      params.projectId,
      params.unitId
    )
  )
}

export async function unitConsumers(req: Request, res: Response) {
  const params = unitParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await unitService.consumers(
      params.organizationId,
      params.projectId,
      params.unitId
    )
  )
}

export async function currentVersion(req: Request, res: Response) {
  const params = unitParamsSchema.parse(req.params)
  const query = currentVersionQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await deployments.currentVersion(
      params.organizationId,
      params.projectId,
      params.unitId,
      query.environment,
      query.edition
    )
  )
}

export async function createChangeEntry(req: Request, res: Response) {
  const params = projectReleasesParamsSchema.parse(req.params)
  const body = createChangeEntryBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await changeEntries.create(
      params.organizationId,
      params.projectId,
      body,
      actorOf(req, res)
    ),
    201
  )
}

export async function recordDeployment(req: Request, res: Response) {
  const params = projectReleasesParamsSchema.parse(req.params)
  const body = recordDeploymentBodySchema.parse(req.body)
  if (body.environment === 'production' && !holds(req, 'deployments.promote'))
    return sendProjectsError(res, 'projects/forbidden')
  return sendProjectsResult(
    res,
    await deployments.record(
      params.organizationId,
      params.projectId,
      body,
      actorOf(req, res)
    ),
    201
  )
}
