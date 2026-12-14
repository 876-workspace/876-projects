import type { Request, Response } from 'express'
import {
  sendProjectsError,
  sendProjectsList,
  sendProjectsResult,
} from '../../http/result.js'
import { getSessionUserId } from '../../http/session-auth.js'
import type { ProjectActor } from '../projects/project-activity.js'
import { getRequestProjectAccessScope } from '../software/project-access.js'
import * as changeEntries from './change-entries.service.js'
import * as deployments from './deployments.service.js'
import {
  formatPublicChangelogFeed,
  getPublicChangelog,
  parseChangelogTarget,
  whatsNew as getWhatsNew,
} from './release-changelog.service.js'
import { compare } from './release-compare.js'
import { createCoordinatedGoal, impact } from './release-impact.js'
import {
  shippedReport,
  shippedToCsv,
  shippedToMarkdown,
} from './release-shipped.js'
import * as releaseNotes from './release-notes.service.js'
import * as unitService from './release-units.service.js'
import {
  approveReleaseNotesBodySchema,
  approveReleaseNotesParamsSchema,
  compareQuerySchema,
  createChangeEntryBodySchema,
  shippedQuerySchema,
  currentDeploymentsQuerySchema,
  deploymentParamsSchema,
  listChangeEntriesQuerySchema,
  organizationParamsSchema,
  createReleaseUnitBodySchema,
  listReleasesQuerySchema,
  prepareReleaseBodySchema,
  projectReleasesParamsSchema,
  publicChangelogParamsSchema,
  recordDeploymentBodySchema,
  releaseNotesContextQuerySchema,
  rollbackBodySchema,
  updateDeploymentBodySchema,
  releaseIdParamsSchema,
  removeReleaseBodySchema,
  unitParamsSchema,
  updateReleaseBodySchema,
  updateReleaseNotesBodySchema,
  updateReleaseUnitBodySchema,
  whatsNewQuerySchema,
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
  const canConfigurePublic = holds(req, 'settings.edit')
  if (body.publicChangelog === true && !canConfigurePublic)
    return sendProjectsError(res, 'projects/forbidden')
  return sendProjectsResult(
    res,
    await unitService.create(
      params.organizationId,
      params.projectId,
      body,
      actorOf(req, res),
      canConfigurePublic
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
  const canConfigurePublic = holds(req, 'settings.edit')
  if (body.publicChangelog !== undefined && !canConfigurePublic)
    return sendProjectsError(res, 'projects/forbidden')
  return sendProjectsResult(
    res,
    await unitService.update(
      params.organizationId,
      params.projectId,
      params.unitId,
      body,
      actorOf(req, res),
      canConfigurePublic
    )
  )
}

export async function whatsNew(req: Request, res: Response) {
  const params = unitParamsSchema.parse(req.params)
  const query = whatsNewQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await getWhatsNew(
      params.organizationId,
      params.projectId,
      params.unitId,
      query
    )
  )
}

export async function publicChangelog(req: Request, res: Response) {
  res.setHeader('Cache-Control', 'no-store')
  const params = publicChangelogParamsSchema.parse(req.params)
  const query = whatsNewQuerySchema.parse(req.query)
  const { unitKey, format } = parseChangelogTarget(params.unitKey)
  const result = await getPublicChangelog(params.organizationSlug, unitKey, {
    limit: query.limit,
  })
  if (result.error) return sendProjectsResult(res, result)
  if (format === 'json') return sendProjectsResult(res, result)

  const origin = `${req.protocol}://${req.get('host') ?? 'localhost'}`
  const rendered = formatPublicChangelogFeed(result.data, format, origin)
  return res
    .status(200)
    .setHeader('Content-Type', rendered.contentType)
    .send(rendered.body)
}

export async function prepare(req: Request, res: Response) {
  const params = unitParamsSchema.parse(req.params)
  const body = prepareReleaseBodySchema.parse(req.body ?? {})
  return sendProjectsResult(
    res,
    await service.prepare(
      params.organizationId,
      params.projectId,
      { ...body, unit: params.unitId },
      actorOf(req, res)
    ),
    201
  )
}

export async function unitStatus(req: Request, res: Response) {
  const params = unitParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await unitService.status(
      params.organizationId,
      params.projectId,
      params.unitId
    )
  )
}

export async function createChangeEntry(req: Request, res: Response) {
  const params = unitParamsSchema.parse(req.params)
  const body = createChangeEntryBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await changeEntries.create(
      params.organizationId,
      params.projectId,
      { ...body, unit: params.unitId },
      actorOf(req, res)
    ),
    201
  )
}

export async function listChangeEntries(req: Request, res: Response) {
  const params = unitParamsSchema.parse(req.params)
  const query = listChangeEntriesQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await changeEntries.list(
      params.organizationId,
      params.projectId,
      params.unitId,
      query
    )
  )
}

export async function recordDeployment(req: Request, res: Response) {
  const params = releaseIdParamsSchema.parse(req.params)
  const body = recordDeploymentBodySchema.parse(req.body)
  if (body.environment === 'production' && !holds(req, 'deployments.promote'))
    return sendProjectsError(res, 'projects/forbidden')
  return sendProjectsResult(
    res,
    await deployments.record(
      params.organizationId,
      params.projectId,
      { ...body, releaseId: params.releaseId },
      actorOf(req, res),
      holds(req, 'deployments.promote')
    ),
    201
  )
}

export async function updateDeployment(req: Request, res: Response) {
  const params = deploymentParamsSchema.parse(req.params)
  const body = updateDeploymentBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await deployments.update(
      params.organizationId,
      params.projectId,
      params.deploymentId,
      body,
      actorOf(req, res),
      holds(req, 'deployments.promote')
    )
  )
}

export async function rollback(req: Request, res: Response) {
  const params = unitParamsSchema.parse(req.params)
  const body = rollbackBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await deployments.rollback(
      params.organizationId,
      params.projectId,
      params.unitId,
      body,
      actorOf(req, res)
    ),
    201
  )
}

export async function currentDeployments(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = currentDeploymentsQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await deployments.currentForOrganization(
      params.organizationId,
      query,
      getRequestProjectAccessScope(res)
    )
  )
}

export async function unitImpact(req: Request, res: Response) {
  const params = unitParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await impact(params.organizationId, params.projectId, params.unitId)
  )
}

export async function unitImpactGoal(req: Request, res: Response) {
  const params = unitParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await createCoordinatedGoal(
      params.organizationId,
      params.projectId,
      params.unitId,
      actorOf(req, res)
    ),
    201
  )
}

export async function unitCompare(req: Request, res: Response) {
  const params = unitParamsSchema.parse(req.params)
  const query = compareQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await compare(
      params.organizationId,
      params.projectId,
      params.unitId,
      query.from,
      query.to
    )
  )
}

export async function shipped(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = shippedQuerySchema.parse(req.query)
  const result = await shippedReport(
    params.organizationId,
    query,
    getRequestProjectAccessScope(res)
  )
  if (result.error) return sendProjectsResult(res, result)
  if (query.format === 'csv')
    return res.status(200).type('text/csv').send(shippedToCsv(result.data.projects))
  if (query.format === 'markdown')
    return res
      .status(200)
      .type('text/markdown')
      .send(shippedToMarkdown(result.data.projects))
  return sendProjectsResult(res, result)
}

export async function notesContext(req: Request, res: Response) {
  const params = releaseIdParamsSchema.parse(req.params)
  const query = releaseNotesContextQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await releaseNotes.getNotesContext(
      params.organizationId,
      params.projectId,
      params.releaseId,
      query
    )
  )
}

export async function updateNotes(req: Request, res: Response) {
  const params = releaseIdParamsSchema.parse(req.params)
  const body = updateReleaseNotesBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await releaseNotes.updateNotes(
      params.organizationId,
      params.projectId,
      params.releaseId,
      body,
      actorOf(req, res)
    )
  )
}

export async function approveNotes(req: Request, res: Response) {
  const params = approveReleaseNotesParamsSchema.parse(req.params)
  if (!holds(req, 'releases.publish')) {
    return sendProjectsError(res, 'projects/forbidden')
  }
  const body = approveReleaseNotesBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await releaseNotes.approveNotes(
      params.organizationId,
      params.projectId,
      params.releaseId,
      params.view,
      actorOf(req, res),
      body ?? {}
    )
  )
}
