import type { Request, Response } from 'express'

import { getError } from '../../http/errors.js'

import {
  sendProjectsList,
  sendProjectsResult,
  toClientError,
} from '../../http/result.js'
import { PROJECT_LOGO_CSP } from '@876/projects/project-identity'
import { getSessionUserId } from '../../http/session-auth.js'
import { listViewerFrom } from '../list-views/index.js'
import { projectCounts, projectViewFields } from './project-view.js'
import {
  actorFromRequest,
  evaluateProjectAccess,
  resolveProjectActor,
} from '../software/project-access.js'
import * as labels from '../labels/index.js'
import * as tenants from '../tenants/index.js'
import type { ProjectActor } from './project-activity.js'
import { getProjectOverview } from './project-overview.service.js'
import {
  getProjectProgress,
  getProjectProgressDrilldown,
  getProjectProgressHistory,
} from './project-progress.service.js'
import { projectRunsRollupQuerySchema } from '@876/projects/project-execution'
import {
  addMemberBodySchema,
  createProjectBodySchema,
  listProjectsQuerySchema,
  projectCountsQuerySchema,
  memberParamsSchema,
  organizationParamsSchema,
  progressDrilldownQuerySchema,
  progressHistoryQuerySchema,
  progressParamsSchema,
  projectLabelsBodySchema,
  projectParamsSchema,
  projectLogoParamsSchema,
  updateProjectWithLogoBodySchema,
} from './projects.schemas.js'
import { getProjectRunsRollup } from './project-runs.service.js'
import { getProjectVerificationRollup } from './project-verification.service.js'
import * as service from './projects.service.js'
import { projectIdentityBackfillInputSchema } from '@876/projects/project-identity'

const SYNTHETIC_OPERATOR_USER_IDS = new Set(['local-operator'])

/** Session Users act as themselves; trusted callers may attest an agent or system actor. */
function actorOf(req: Request, res: Response): ProjectActor {
  const userId = getSessionUserId(res)
  if (userId) return { type: 'user', id: userId }
  const type = req.header('x-issue-actor-type')
  if (type === 'agent' || type === 'system')
    return { type, id: req.header('x-issue-actor-id')?.trim() || null }
  return { type: 'system', id: null }
}

/**
 * Resolves the acting user creating a Project so they become the default lead
 * and member unless another lead is explicitly specified. Verified sessions
 * never honor caller-supplied actor headers; trusted service callers may attest
 * a user or membership header or carry an operator claim on the service token.
 */
function creatorOf(
  req: Request,
  res: Response
): service.ProjectCreator | undefined {
  const sessionUserId = getSessionUserId(res)
  if (sessionUserId) return { userId: sessionUserId }
  const actorUserId = req.header('x-actor-user-id')?.trim()
  const actorMembershipId = req.header('x-actor-membership-id')?.trim()
  if (actorUserId || actorMembershipId) {
    return {
      ...(actorUserId ? { userId: actorUserId } : {}),
      ...(actorMembershipId ? { membershipId: actorMembershipId } : {}),
    }
  }
  const authUserId =
    typeof res.locals.projectsAuth?.userId === 'string'
      ? res.locals.projectsAuth.userId.trim()
      : ''
  if (authUserId && !SYNTHETIC_OPERATOR_USER_IDS.has(authUserId)) {
    return { userId: authUserId }
  }
  return undefined
}

export async function backfillIdentities(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = projectIdentityBackfillInputSchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.backfillIdentities(params.organizationId, body)
  )
}

export async function list(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = listProjectsQuerySchema.parse(req.query)
  const result = await service.list(
    params.organizationId,
    query,
    actorFromRequest(req, res),
    listViewerFrom(req, res)
  )
  return sendProjectsList(
    res,
    result,
    `/v1/organizations/${params.organizationId}/projects`
  )
}

export async function counts(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await projectCounts(
      params.organizationId,
      projectCountsQuerySchema.parse(req.query),
      listViewerFrom(req, res),
      actorFromRequest(req, res)
    )
  )
}

export async function viewFields(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await projectViewFields(params.organizationId, actorFromRequest(req, res))
  )
}

export async function create(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = createProjectBodySchema.parse(req.body)
  const result = await service.create(
    params.organizationId,
    body,
    creatorOf(req, res)
  )
  return sendProjectsResult(res, result, 201)
}

export async function retrieve(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const actor = await resolveProjectActor(req, res)
  const result = await service.retrieve(
    params.organizationId,
    params.projectId,
    actor
  )
  return sendProjectsResult(res, result)
}

export async function update(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const body = updateProjectWithLogoBodySchema.parse(req.body)
  const result = await service.update(
    params.organizationId,
    params.projectId,
    body,
    actorOf(req, res),
    body.logo !== undefined ? await resolveProjectActor(req, res) : undefined
  )
  return sendProjectsResult(res, result)
}

export async function retrieveLogo(req: Request, res: Response) {
  const params = projectLogoParamsSchema.parse(req.params)
  const result = await service.retrieveLogo(
    params.organizationId,
    params.projectId,
    params.fileId,
    await resolveProjectActor(req, res)
  )
  if (result.error)
    return res.status(result.error.httpStatus).json({
      data: null,
      error: toClientError(result.error),
    })
  return res
    .set({
      'Content-Type': result.data.contentType,
      'Content-Security-Policy': PROJECT_LOGO_CSP,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-cache',
    })
    .send(result.data.bytes)
}

export async function remove(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const result = await service.remove(
    params.organizationId,
    params.projectId,
    actorOf(req, res)
  )
  return sendProjectsResult(res, result)
}

export async function listMembers(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const result = await service.listMembers(
    params.organizationId,
    params.projectId
  )
  return sendProjectsList(
    res,
    result,
    `/v1/organizations/${params.organizationId}/projects/${params.projectId}/members`
  )
}

export async function addMember(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const body = addMemberBodySchema.parse(req.body)
  const result = await service.addMember(
    params.organizationId,
    params.projectId,
    body,
    actorOf(req, res)
  )
  return sendProjectsResult(res, result, 201)
}

export async function removeMember(req: Request, res: Response) {
  const params = memberParamsSchema.parse(req.params)
  const result = await service.removeMember(
    params.organizationId,
    params.projectId,
    params.userId,
    actorOf(req, res)
  )
  return sendProjectsResult(res, result)
}

async function ownedProject(
  req: Request,
  res: Response,
  organizationId: string,
  projectRef: string,
  access: 'read' | 'write' = 'read'
) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return {
      tenantId: null,
      project: null,
      error: getError('projects/tenant-not-found'),
    }
  const project = await service.resolveProjectRow(tenant.id, projectRef)
  if (!project)
    return {
      tenantId: null,
      project: null,
      error: getError('projects/project-not-found'),
    }
  const actor = await resolveProjectActor(req, res, tenant.id)
  const scopeRow = {
    id: project.id,
    tenantId: project.tenantId ?? tenant.id,
    visibility: project.visibility ?? 'organization',
  }
  const decision = await evaluateProjectAccess(scopeRow, actor, access)
  if (!decision.allowed)
    return { tenantId: null, project: null, error: decision.error }
  return { tenantId: tenant.id, project, error: null }
}

export async function overview(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const owner = await ownedProject(
    req,
    res,
    params.organizationId,
    params.projectId
  )
  if (owner.error)
    return sendProjectsResult(res, { data: null, error: owner.error })
  return sendProjectsResult(
    res,
    await getProjectOverview(params.organizationId, owner.project.id)
  )
}

export async function runsRollup(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const query = projectRunsRollupQuerySchema.parse(req.query)
  const owner = await ownedProject(
    req,
    res,
    params.organizationId,
    params.projectId
  )
  if (owner.error)
    return sendProjectsResult(res, { data: null, error: owner.error })
  const result = await getProjectRunsRollup(owner.tenantId, owner.project.id, {
    teamId: query.team,
    issueId: query.issue,
    agent: query.agent,
  })
  return sendProjectsResult(
    res,
    result.data
      ? {
          data: { object: 'projects.project-runs' as const, ...result.data },
          error: null,
        }
      : { data: null, error: result.error }
  )
}

export async function verificationRollup(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const owner = await ownedProject(
    req,
    res,
    params.organizationId,
    params.projectId
  )
  if (owner.error)
    return sendProjectsResult(res, { data: null, error: owner.error })
  const result = await getProjectVerificationRollup(
    owner.tenantId,
    owner.project.id
  )
  return sendProjectsResult(
    res,
    result.data
      ? {
          data: {
            object: 'projects.project-verification' as const,
            ...result.data,
          },
          error: null,
        }
      : { data: null, error: result.error }
  )
}

export async function progress(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const owner = await ownedProject(
    req,
    res,
    params.organizationId,
    params.projectId
  )
  if (owner.error)
    return sendProjectsResult(res, { data: null, error: owner.error })
  const data = await getProjectProgress(owner.tenantId, owner.project.id)
  return sendProjectsResult(
    res,
    data
      ? { data, error: null }
      : { data: null, error: getError('projects/project-not-found') }
  )
}

export async function progressDrilldown(req: Request, res: Response) {
  const params = progressParamsSchema.parse(req.params)
  const query = progressDrilldownQuerySchema.parse(req.query)
  const owner = await ownedProject(
    req,
    res,
    params.organizationId,
    params.projectId
  )
  if (owner.error)
    return sendProjectsResult(res, { data: null, error: owner.error })
  return sendProjectsResult(
    res,
    await getProjectProgressDrilldown(
      owner.tenantId,
      owner.project.id,
      params.dimension,
      query.bucket,
      query.limit
    )
  )
}

export async function progressHistory(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const query = progressHistoryQuerySchema.parse(req.query)
  const owner = await ownedProject(
    req,
    res,
    params.organizationId,
    params.projectId
  )
  if (owner.error)
    return sendProjectsResult(res, { data: null, error: owner.error })
  return sendProjectsResult(
    res,
    await getProjectProgressHistory(
      owner.tenantId,
      owner.project.id,
      query.days
    )
  )
}

export async function listLabels(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const owner = await ownedProject(
    req,
    res,
    params.organizationId,
    params.projectId
  )
  if (owner.error)
    return sendProjectsResult(res, { data: null, error: owner.error })
  const { labels: items, total } = await labels.listEntityLabels(
    owner.tenantId,
    'project',
    owner.project.id
  )
  return sendProjectsList(
    res,
    {
      data: { items, hasMore: total > items.length, totalCount: total },
      error: null,
    },
    `/v1/organizations/${params.organizationId}/projects/${params.projectId}/labels`
  )
}

export async function setLabels(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const body = projectLabelsBodySchema.parse(req.body)
  const owner = await ownedProject(
    req,
    res,
    params.organizationId,
    params.projectId,
    'write'
  )
  if (owner.error)
    return sendProjectsResult(res, { data: null, error: owner.error })
  const project = owner.project
  if (
    body.expectedRevision !== undefined &&
    project.revision !== body.expectedRevision
  ) {
    return sendProjectsResult(res, {
      data: null,
      error: getError('projects/project-revision-conflict', {
        param: 'expectedRevision',
        description: `Expected revision ${body.expectedRevision} but the current revision is ${project.revision}.`,
        details: {
          expectedRevision: body.expectedRevision,
          currentRevision: project.revision,
        },
      }),
    })
  }
  const result = await labels.setEntityLabels(
    owner.tenantId,
    'project',
    project.id,
    body.labelIds
  )
  if (result.error) return sendProjectsResult(res, result)
  return sendProjectsList(
    res,
    {
      data: {
        items: result.data,
        hasMore: false,
        totalCount: result.data.length,
      },
      error: null,
    },
    `/v1/organizations/${params.organizationId}/projects/${params.projectId}/labels`
  )
}
