import type { Request, Response } from 'express'

import {
  sendProjectsError,
  sendProjectsList,
  sendProjectsResult,
} from '../../http/result.js'
import { getSessionUserId } from '../../http/session-auth.js'
import { listViewerFrom } from '../list-views/index.js'
import { initiativeCounts, initiativeViewFields } from './initiative-view.js'
import type { ProjectActor } from '../projects/project-activity.js'
import {
  actorFromRequest,
  getRequestProjectAccessScope,
  readableTeamIdsFor,
  resolveProjectActor,
  resolveProjectScope,
  sendAccessFailure,
} from '../software/project-access.js'
import * as links from './initiative-projects.service.js'
import * as rollups from './initiative-rollup.service.js'
import {
  attachProjectBodySchema,
  createInitiativeBodySchema,
  createInitiativeProjectBodySchema,
  initiativeCountsQuerySchema,
  initiativeLabelsBodySchema,
  initiativeParamsSchema,
  initiativeProjectParamsSchema,
  listChildrenQuerySchema,
  listInitiativesQuerySchema,
  organizationParamsSchema,
  projectInitiativesParamsSchema,
  reorderProjectsBodySchema,
  reparentInitiativeBodySchema,
  rollupBatchQuerySchema,
  updateInitiativeBodySchema,
} from './initiatives.schemas.js'
import * as service from './initiatives.service.js'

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

function creatorOf(
  req: Request,
  res: Response
): { userId?: string; membershipId?: string } | undefined {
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

const base = (organizationId: string) =>
  `/v1/organizations/${organizationId}/initiatives`

export async function list(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = listInitiativesQuerySchema.parse(req.query)
  return sendProjectsList(
    res,
    await service.list(params.organizationId, query, listViewerFrom(req, res)),
    base(params.organizationId)
  )
}

export async function counts(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await initiativeCounts(
      params.organizationId,
      initiativeCountsQuerySchema.parse(req.query),
      listViewerFrom(req, res)
    )
  )
}

export async function viewFields(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await initiativeViewFields(
      params.organizationId,
      await readableTeamIdsFor(actorFromRequest(req, res))
    )
  )
}

export async function create(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = createInitiativeBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.create(params.organizationId, body, actorOf(req, res)),
    201
  )
}

export async function retrieve(req: Request, res: Response) {
  const params = initiativeParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.retrieve(params.organizationId, params.initiativeId)
  )
}

export async function update(req: Request, res: Response) {
  const params = initiativeParamsSchema.parse(req.params)
  const body = updateInitiativeBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.update(
      params.organizationId,
      params.initiativeId,
      body,
      actorOf(req, res)
    )
  )
}

export async function remove(req: Request, res: Response) {
  const params = initiativeParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.remove(
      params.organizationId,
      params.initiativeId,
      actorOf(req, res)
    )
  )
}

export async function reparent(req: Request, res: Response) {
  const params = initiativeParamsSchema.parse(req.params)
  const body = reparentInitiativeBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.reparent(
      params.organizationId,
      params.initiativeId,
      body.parentInitiativeId,
      actorOf(req, res)
    )
  )
}

export async function listChildren(req: Request, res: Response) {
  const params = initiativeParamsSchema.parse(req.params)
  const query = listChildrenQuerySchema.parse(req.query)
  return sendProjectsList(
    res,
    await service.listChildren(
      params.organizationId,
      params.initiativeId,
      query
    ),
    `${base(params.organizationId)}/${params.initiativeId}/children`
  )
}

export async function retrieveRollup(req: Request, res: Response) {
  const params = initiativeParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await rollups.retrieveRollup(
      params.organizationId,
      params.initiativeId,
      getRequestProjectAccessScope(res)
    )
  )
}

export async function listRollups(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = rollupBatchQuerySchema.parse(req.query)
  return sendProjectsList(
    res,
    await rollups.listRollups(
      params.organizationId,
      query.ids,
      getRequestProjectAccessScope(res)
    ),
    `${base(params.organizationId)}/rollups`
  )
}

export async function listProjects(req: Request, res: Response) {
  const params = initiativeParamsSchema.parse(req.params)
  const query = listChildrenQuerySchema.parse(req.query)
  const scope = getRequestProjectAccessScope(res)
  const result = await links.listProjects(
    params.organizationId,
    params.initiativeId,
    query,
    scope && !scope.unrestricted ? [...scope.readableIds] : undefined
  )
  return sendProjectsList(
    res,
    result,
    `${base(params.organizationId)}/${params.initiativeId}/projects`
  )
}

export async function attachProject(req: Request, res: Response) {
  const params = initiativeParamsSchema.parse(req.params)
  const body = attachProjectBodySchema.parse(req.body)
  try {
    const actor = await resolveProjectActor(req, res)
    const checked = await resolveProjectScope(
      params.organizationId,
      body.projectId,
      actor,
      'write'
    )
    if (checked.error)
      return sendProjectsResult(res, { data: null, error: checked.error })
  } catch (error) {
    if (sendAccessFailure(res, error)) return
    throw error
  }
  return sendProjectsResult(
    res,
    await links.attachProject(
      params.organizationId,
      params.initiativeId,
      body,
      actorOf(req, res)
    ),
    201
  )
}

export async function detachProject(req: Request, res: Response) {
  const params = initiativeProjectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await links.detachProject(
      params.organizationId,
      params.initiativeId,
      params.projectId,
      actorOf(req, res)
    )
  )
}

export async function reorderProjects(req: Request, res: Response) {
  const params = initiativeParamsSchema.parse(req.params)
  const body = reorderProjectsBodySchema.parse(req.body)
  const scope = getRequestProjectAccessScope(res)
  if (scope && !scope.unrestricted) {
    try {
      const actor = await resolveProjectActor(req, res)
      for (const projectId of body.projectIds) {
        const checked = await resolveProjectScope(
          params.organizationId,
          projectId,
          actor,
          'write'
        )
        if (checked.error)
          return sendProjectsResult(res, { data: null, error: checked.error })
      }
    } catch (error) {
      if (sendAccessFailure(res, error)) return
      throw error
    }
  }
  const result = await links.reorderProjects(
    params.organizationId,
    params.initiativeId,
    body.projectIds,
    scope && !scope.unrestricted ? [...scope.readableIds] : undefined
  )
  return sendProjectsList(
    res,
    result,
    `${base(params.organizationId)}/${params.initiativeId}/projects`
  )
}

export async function createProject(req: Request, res: Response) {
  const params = initiativeParamsSchema.parse(req.params)
  const body = createInitiativeProjectBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await links.createProject(
      params.organizationId,
      params.initiativeId,
      body,
      actorOf(req, res),
      creatorOf(req, res)
    ),
    201
  )
}

export async function listProjectInitiatives(req: Request, res: Response) {
  const params = projectInitiativesParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await links.listInitiativesOfProject(
      params.organizationId,
      params.projectId
    ),
    `/v1/organizations/${params.organizationId}/projects/${params.projectId}/initiatives`
  )
}

export async function listLabels(req: Request, res: Response) {
  const params = initiativeParamsSchema.parse(req.params)
  const result = await service.listLabels(
    params.organizationId,
    params.initiativeId
  )
  if (result.error) return sendProjectsResult(res, result)
  const { labels, total } = result.data
  return sendProjectsList(
    res,
    {
      data: {
        items: labels,
        hasMore: total > labels.length,
        totalCount: total,
      },
      error: null,
    },
    `${base(params.organizationId)}/${params.initiativeId}/labels`
  )
}

export async function setLabels(req: Request, res: Response) {
  const params = initiativeParamsSchema.parse(req.params)
  const body = initiativeLabelsBodySchema.parse(req.body)
  const result = await service.setLabels(
    params.organizationId,
    params.initiativeId,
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
    `${base(params.organizationId)}/${params.initiativeId}/labels`
  )
}

export async function listActivity(req: Request, res: Response) {
  const params = initiativeParamsSchema.parse(req.params)
  const query = listChildrenQuerySchema.parse(req.query)
  return sendProjectsList(
    res,
    await service.listActivity(
      params.organizationId,
      params.initiativeId,
      query
    ),
    `${base(params.organizationId)}/${params.initiativeId}/activity`
  )
}
