import type { Request, Response } from 'express'

import type { CoordinationSubjectType } from './coordination.subject.js'

import { sendProjectsList, sendProjectsResult } from '../../http/result.js'
import { requestModules } from '../../http/module-access.js'
import {
  getSessionPrincipal,
  getSessionUserId,
} from '../../http/session-auth.js'
import {
  createResourcePinBodySchema,
  createSavedViewBodySchema,
  createStatusUpdateBodySchema,
  createStatusUpdateCommentBodySchema,
  getDraftContextQuerySchema,
  listPageQuerySchema,
  listUpdatesQuerySchema,
  listSavedViewsQuerySchema,
  organizationParamsSchema,
  pinParamsSchema,
  projectParamsSchema,
  updateCommentParamsSchema,
  updateParamsSchema,
  updateResourcePinBodySchema,
  updateSavedViewBodySchema,
  updateStatusUpdateBodySchema,
  viewParamsSchema,
} from './coordination.schemas.js'
import { resolveProjectActor, resolveProjectScope } from '../software/project-access.js'
import type { CoordinationViewer } from './coordination.viewer.js'
import * as draftContext from './draft-context.service.js'
import * as pins from './resource-pins.service.js'
import * as views from './saved-views.service.js'
import * as updates from './status-updates.service.js'

function typeOf(res: Response): CoordinationSubjectType {
  return res.locals.coordinationSubjectType === 'initiative'
    ? 'initiative'
    : 'project'
}

function projectUrl(req: Request, suffix: string) {
  const { organizationId, projectId } = projectParamsSchema.parse({
    organizationId: req.params.organizationId,
    projectId: req.params.projectId,
  })
  const segment = req.baseUrl.includes('/initiatives/')
    ? 'initiatives'
    : 'projects'
  return `/v1/organizations/${organizationId}/${segment}/${projectId}/${suffix}`
}

/** Session identity wins; the service tier attests the user by header. */
function sessionOrHeaderUserId(req: Request, res: Response): string | null {
  return getSessionUserId(res) ?? req.header('x-actor-user-id')?.trim() ?? null
}

export function viewerFrom(req: Request, res: Response): CoordinationViewer {
  const raw = req.header('x-actor-permissions')
  return {
    userId: sessionOrHeaderUserId(req, res),
    // A present but empty header means no permissions, not unrestricted.
    permissions:
      raw !== undefined
        ? raw
            .split(',')
            .map((entry) => entry.trim())
            .filter(Boolean)
        : null,
  }
}

function savedViewerFrom(req: Request, res: Response): CoordinationViewer {
  const viewer = viewerFrom(req, res)
  const modules = async () =>
    getSessionPrincipal(res)?.modules ?? (await requestModules(req))
  const projects = new Map<string, Promise<string | null>>()
  return {
    ...viewer,
    modules,
    readablePlanProject(projectRef) {
      const cached = projects.get(projectRef)
      if (cached) return cached
      const lookup = (async () => {
        if (!viewer.userId || !(await modules())?.includes('delivery')) return null
        const actor = await resolveProjectActor(req, res)
        if (actor.denied || actor.kind === 'agent' ||
            (actor.userId ?? actor.attestedUserId) !== viewer.userId) return null
        const { organizationId } = organizationParamsSchema.parse(req.params)
        const { scope } = await resolveProjectScope(organizationId, projectRef, actor)
        return scope?.projectId ?? null
      })()
      projects.set(projectRef, lookup)
      return lookup
    },
  }
}

export async function listUpdates(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const query = listUpdatesQuerySchema.parse(req.query)
  return sendProjectsList(
    res,
    await updates.listUpdates(
      params.organizationId,
      params.projectId,
      query,
      viewerFrom(req, res),
      typeOf(res)
    ),
    projectUrl(req, 'updates')
  )
}

export async function previewUpdateChanges(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(res, await updates.previewUpdateChanges(
    params.organizationId, params.projectId, typeOf(res)
  ))
}

export async function getDraftContext(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const query = getDraftContextQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await draftContext.getDraftContext(
      params.organizationId,
      params.projectId,
      query,
      typeOf(res)
    )
  )
}

export async function createUpdate(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const body = createStatusUpdateBodySchema.parse(req.body)
  const userId = getSessionUserId(res)
  return sendProjectsResult(
    res,
    await updates.createUpdate(
      params.organizationId,
      params.projectId,
      userId ? { ...body, authorUserId: userId } : body,
      typeOf(res)
    ),
    201
  )
}

export async function retrieveUpdate(req: Request, res: Response) {
  const params = updateParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await updates.retrieveUpdate(
      params.organizationId,
      params.projectId,
      params.updateId,
      typeOf(res),
      sessionOrHeaderUserId(req, res)
    )
  )
}

export async function publishUpdate(req: Request, res: Response) {
  const params = updateParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await updates.publishUpdate(
      params.organizationId,
      params.projectId,
      params.updateId,
      sessionOrHeaderUserId(req, res),
      typeOf(res)
    )
  )
}

export async function editUpdate(req: Request, res: Response) {
  const params = updateParamsSchema.parse(req.params)
  const body = updateStatusUpdateBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await updates.editUpdate(
      params.organizationId,
      params.projectId,
      params.updateId,
      body,
      typeOf(res)
    )
  )
}

export async function removeUpdate(req: Request, res: Response) {
  const params = updateParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await updates.removeUpdate(
      params.organizationId,
      params.projectId,
      params.updateId,
      typeOf(res)
    )
  )
}

export async function listComments(req: Request, res: Response) {
  const params = updateParamsSchema.parse(req.params)
  const query = listPageQuerySchema.parse(req.query)
  return sendProjectsList(
    res,
    await updates.listComments(
      params.organizationId,
      params.projectId,
      params.updateId,
      query,
      typeOf(res),
      sessionOrHeaderUserId(req, res)
    ),
    projectUrl(req, `updates/${params.updateId}/comments`)
  )
}

export async function createComment(req: Request, res: Response) {
  const params = updateParamsSchema.parse(req.params)
  const body = createStatusUpdateCommentBodySchema.parse(req.body)
  const userId = getSessionUserId(res)
  return sendProjectsResult(
    res,
    await updates.createComment(
      params.organizationId,
      params.projectId,
      params.updateId,
      userId ? { ...body, authorUserId: userId } : body,
      typeOf(res)
    ),
    201
  )
}

export async function removeComment(req: Request, res: Response) {
  const params = updateCommentParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await updates.removeComment(
      params.organizationId,
      params.projectId,
      params.updateId,
      params.commentId,
      typeOf(res)
    )
  )
}

export async function listResources(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await pins.listResources(
      params.organizationId,
      params.projectId,
      typeOf(res)
    ),
    projectUrl(req, 'resources')
  )
}

export async function createResource(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const body = createResourcePinBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await pins.createResource(
      params.organizationId,
      params.projectId,
      body,
      sessionOrHeaderUserId(req, res),
      typeOf(res)
    ),
    201
  )
}

export async function updateResource(req: Request, res: Response) {
  const params = pinParamsSchema.parse(req.params)
  const body = updateResourcePinBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await pins.updateResource(
      params.organizationId,
      params.projectId,
      params.pinId,
      body,
      typeOf(res)
    )
  )
}

export async function removeResource(req: Request, res: Response) {
  const params = pinParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await pins.removeResource(
      params.organizationId,
      params.projectId,
      params.pinId,
      typeOf(res)
    )
  )
}

export async function listViews(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = listSavedViewsQuerySchema.parse(req.query)
  return sendProjectsList(
    res,
    await views.listViews(
      params.organizationId,
      query,
      savedViewerFrom(req, res)
    ),
    `/v1/organizations/${params.organizationId}/views`
  )
}

export async function createView(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = createSavedViewBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await views.createView(
      params.organizationId,
      body,
      savedViewerFrom(req, res)
    ),
    201
  )
}

export async function retrieveView(req: Request, res: Response) {
  const params = viewParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await views.retrieveView(
      params.organizationId,
      params.viewId,
      savedViewerFrom(req, res)
    )
  )
}

export async function updateView(req: Request, res: Response) {
  const params = viewParamsSchema.parse(req.params)
  const body = updateSavedViewBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await views.updateView(
      params.organizationId,
      params.viewId,
      body,
      savedViewerFrom(req, res)
    )
  )
}

export async function removeView(req: Request, res: Response) {
  const params = viewParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await views.removeView(
      params.organizationId,
      params.viewId,
      savedViewerFrom(req, res)
    )
  )
}
