import type { Request, Response } from 'express'
import { projectSourceObservationSchema } from '@876/projects/contracts'
import { observeProjectSource, listProjectSources } from './software.sources.js'
import { reconcileDurably } from './software.obligation-service.js'

import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import { sendProjectsResult } from '../../http/result.js'
import { listForTarget } from '../delivery/delivery.decision-references.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import {
  canReadSharedScope,
  getAccessibleProjectScope,
  resolveProjectActor,
} from './project-access.js'
import {
  bindingBodySchema,
  changeTourQuerySchema,
  entityParamsSchema,
  listEntitiesQuerySchema,
  projectParamsSchema,
  relationBodySchema,
  relationParamsSchema,
  reconcileBodySchema,
  reviewBodySchema,
  bindingReviewBodySchema,
  seedBodySchema,
  upsertEntityBodySchema,
  workLinkBodySchema,
} from './software.schemas.js'
import * as seed from './software.seed.js'
import * as service from './software.service.js'
import * as changeTour from './software.change-tour.js'
import { actorFromRequest } from './knowledge.actor.js'
import * as overviewService from './software.overview.js'
import * as book from './software.book.js'
import { requestModules } from '../../http/module-access.js'

export async function list(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const query = listEntitiesQuerySchema.parse(req.query)
  const result = await service.list(params.organizationId, params.projectId, {
    q: query.q,
    kind: query.kind,
    reviewState: query.review_state,
    parentEntityId: query.parent,
    path: query.path,
    limit: query.limit,
    after: query.starting_after,
  })
  return sendProjectsResult(res, result)
}

export async function observeSource(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await observeProjectSource(
      params.organizationId,
      params.projectId,
      projectSourceObservationSchema.parse(req.body)
    )
  )
}

export async function listSources(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await listProjectSources(params.organizationId, params.projectId)
  )
}

export async function upsert(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const body = upsertEntityBodySchema.parse(req.body)
  const result = await service.upsert(
    params.organizationId,
    params.projectId,
    body
  )
  return sendProjectsResult(
    res,
    result,
    result.data?.revision === 1 ? 201 : 200
  )
}

export async function seedStructuralMap(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const body = seedBodySchema.parse(req.body)
  const result = await seed.seedStructuralMap(
    params.organizationId,
    params.projectId,
    body,
    actorFromRequest(req, res)
  )
  return sendProjectsResult(
    res,
    result,
    result.data && result.data.created.length > 0 ? 201 : 200
  )
}

export async function retrieve(req: Request, res: Response) {
  const params = entityParamsSchema.parse(req.params)
  const result = await service.get(
    params.organizationId,
    params.projectId,
    params.entityRef
  )
  return sendProjectsResult(res, result)
}

export async function detail(req: Request, res: Response) {
  const params = entityParamsSchema.parse(req.params)
  const result = await service.detail(
    params.organizationId,
    params.projectId,
    params.entityRef,
    actorFromRequest(req, res)
  )
  return sendProjectsResult(res, result)
}

export async function relate(req: Request, res: Response) {
  const params = entityParamsSchema.parse(req.params)
  const body = relationBodySchema.parse(req.body)
  const result = await service.relate(
    params.organizationId,
    params.projectId,
    params.entityRef,
    body,
    actorFromRequest(req, res)
  )
  return sendProjectsResult(res, result, 201)
}

export async function removeRelation(req: Request, res: Response) {
  const params = relationParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.removeRelation(
      params.organizationId,
      params.projectId,
      params.entityRef,
      params.relationId
    )
  )
}

export async function bind(req: Request, res: Response) {
  const params = entityParamsSchema.parse(req.params)
  const body = bindingBodySchema.parse(req.body)
  const result = await service.addBinding(
    params.organizationId,
    params.projectId,
    params.entityRef,
    body
  )
  return sendProjectsResult(res, result, 201)
}

export async function linkWork(req: Request, res: Response) {
  const params = entityParamsSchema.parse(req.params)
  const body = workLinkBodySchema.parse(req.body)
  const result = await service.linkWork(
    params.organizationId,
    params.projectId,
    params.entityRef,
    body
  )
  return sendProjectsResult(res, result, 201)
}

export async function reconcile(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const body = reconcileBodySchema.parse(req.body)
  const result = await reconcileDurably(
    params.organizationId,
    params.projectId,
    body
  )
  return sendProjectsResult(res, result)
}

export async function tour(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  const query = changeTourQuerySchema.parse(req.query)
  const result = await changeTour.getChangeTour(
    params.organizationId,
    params.projectId,
    query.issue,
    query.run,
    actorFromRequest(req, res)
  )
  return sendProjectsResult(res, result)
}

export async function overview(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await overviewService.overview(params.organizationId, params.projectId)
  )
}

export async function review(req: Request, res: Response) {
  const params = entityParamsSchema.parse(req.params)
  const body = reviewBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.review(
      params.organizationId,
      params.projectId,
      params.entityRef,
      body
    )
  )
}

export async function reviewBinding(req: Request, res: Response) {
  const params = entityParamsSchema
    .extend({ linkId: entityParamsSchema.shape.entityRef })
    .parse(req.params)
  const body = bindingReviewBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.reviewBinding(
      params.organizationId,
      params.projectId,
      params.entityRef,
      params.linkId,
      body
    )
  )
}

export async function decisions(req: Request, res: Response) {
  const organizationId =
    (req.params.organizationId as string | undefined) ??
    (req.query.organizationId as string | undefined) ??
    ''
  const projectRef = (req.params.projectId as string | undefined) ?? ''
  const entityRef =
    (req.params.entityId as string | undefined) ??
    (req.params.entityRef as string | undefined) ??
    ''
  let targetEntityId = entityRef
  const tenant = organizationId
    ? await tenants.resolveTenant(organizationId)
    : null
  if (projectRef) {
    if (!tenant) {
      return sendProjectsResult(res, {
        data: null,
        error: getError('projects/tenant-not-found'),
      })
    }
    const project = await projects.resolveProject(tenant.id, projectRef)
    if (!project) {
      return sendProjectsResult(res, {
        data: null,
        error: getError('projects/project-not-found'),
      })
    }
    const entity = await prisma.softwareEntity.findFirst({
      where: {
        tenantId: tenant.id,
        projectId: project.id,
        OR: [{ id: entityRef }, { key: entityRef }],
      },
      select: { id: true },
    })
    if (!entity) {
      return sendProjectsResult(res, {
        data: null,
        error: getError('projects/software-entity-not-found'),
      })
    }
    targetEntityId = entity.id
  }
  const result = await listForTarget(organizationId, {
    targetType: 'software-entity',
    targetId: targetEntityId,
  })
  if (result.error === null && tenant) {
    const actor = await resolveProjectActor(req, res, tenant.id)
    const scope = await getAccessibleProjectScope(tenant.id, actor)
    if (!scope.unrestricted) {
      const allowShared = canReadSharedScope(actor)
      result.data = result.data.filter((item) =>
        item.decision.projectId
          ? scope.readableIds.has(item.decision.projectId)
          : allowShared
      )
    }
  }
  return sendProjectsResult(res, result)
}

export async function catalogTree(req: Request, res: Response) {
  const params = projectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await book.catalog(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId
    )
  )
}

export async function moduleBook(req: Request, res: Response) {
  const params = entityParamsSchema.parse(req.params)
  const modules = await requestModules(req)
  return sendProjectsResult(
    res,
    await book.book(
      actorFromRequest(req, res),
      params.organizationId,
      params.projectId,
      params.entityRef,
      { canReadPlans: modules?.includes('delivery') ?? false }
    )
  )
}
