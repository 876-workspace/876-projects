import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express'
import { prisma } from '../../db/index.js'
import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import { guardReport } from '../delivery/delivery.access.js'
import {
  attachOrganizationProjectScope,
  isPlainService,
  requireProjectAccessVia,
  resolveProjectActor,
  resolveProjectScope,
  sendAccessFailure,
} from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
import * as controller from './reviews.controller.js'

async function projectIdForExecutionId(
  organizationId: string,
  executionId: string
): Promise<string | null> {
  if (!executionId) return null
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return null
  const exec = await prisma.execution.findFirst({
    where: { tenantId: tenant.id, id: executionId },
    select: { run: { select: { projectId: true } } },
  })
  return exec?.run?.projectId ?? null
}

async function projectIdForExecutionParam(
  req: Request,
  organizationId: string
): Promise<string | null> {
  return projectIdForExecutionId(organizationId, String(req.params.id ?? ''))
}

async function projectIdForExecutionQuery(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const execId = typeof req.query.execution === 'string' ? req.query.execution : ''
  return projectIdForExecutionId(organizationId, execId)
}

async function projectIdForExecutionBody(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const body = req.body as { execution?: unknown } | undefined
  const execId = typeof body?.execution === 'string' ? body.execution : ''
  return projectIdForExecutionId(organizationId, execId)
}

async function projectIdForFindingParam(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return null
  const finding = await prisma.reviewFinding.findFirst({
    where: { tenantId: tenant.id, id: String(req.params.id ?? '') },
    select: {
      review: {
        select: { execution: { select: { run: { select: { projectId: true } } } } },
      },
    },
  })
  return finding?.review?.execution?.run?.projectId ?? null
}

const guardCorrectionBody: RequestHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const organizationId = String(req.params.organizationId ?? '')
    const actor = await resolveProjectActor(req, res)
    if (isPlainService(actor)) {
      if (actor.operatorRead) return sendProjectsError(res, 'projects/forbidden')
      return next()
    }
    const tenant = await tenants.resolveTenant(organizationId)
    if (!tenant) return sendProjectsError(res, 'projects/finding-not-found')
    const body = req.body as { findingIds?: unknown } | undefined
    const findingIds = Array.isArray(body?.findingIds)
      ? body.findingIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
      : []
    if (findingIds.length === 0) return next()
    const findings = await prisma.reviewFinding.findMany({
      where: { tenantId: tenant.id, id: { in: findingIds } },
      select: {
        id: true,
        review: {
          select: { execution: { select: { run: { select: { projectId: true } } } } },
        },
      },
    })
    if (findings.length !== findingIds.length) {
      return sendProjectsError(res, 'projects/finding-not-found')
    }
    const projectIds = new Set<string>()
    for (const f of findings) {
      const pid = f.review?.execution?.run?.projectId
      if (!pid) return sendProjectsError(res, 'projects/finding-not-found')
      projectIds.add(pid)
    }
    for (const pid of projectIds) {
      const checked = await resolveProjectScope(
        organizationId,
        pid,
        actor,
        'write',
        { notFoundCode: 'projects/finding-not-found' }
      )
      if (checked.error) {
        return sendProjectsResult(res, { data: null, error: checked.error })
      }
    }
    next()
  } catch (error) {
    if (sendAccessFailure(res, error)) return
    next(error)
  }
}

export function createReviewsRouter() {
  const router = Router({ mergeParams: true })
  const guard = [requireInternalKey, requireModules('delivery')]
  const orgScope = attachOrganizationProjectScope()
  const guardFinding = requireProjectAccessVia(projectIdForFindingParam, undefined, {
    notFoundCode: 'projects/finding-not-found',
  })
  const guardExecScan = requireProjectAccessVia(
    projectIdForExecutionParam,
    'write',
    { notFoundCode: 'projects/execution-not-found' }
  )
  const guardExecReadQuery = requireProjectAccessVia(
    projectIdForExecutionQuery,
    'read',
    { notFoundCode: 'projects/execution-not-found' }
  )
  const guardExecWriteBody = requireProjectAccessVia(
    projectIdForExecutionBody,
    'write',
    { notFoundCode: 'projects/execution-not-found' }
  )

  router.post('/reviews', [...guard, guardExecWriteBody], controller.submit)
  router.get('/reviews/quality', [...guard, orgScope], controller.quality)
  router.get('/reviews/patterns', [...guard, orgScope], controller.patterns)
  router.get('/reviews/unreviewed', [...guard, orgScope], controller.unreviewed)
  router.post(
    '/escaped-defects',
    [...guard, guardExecWriteBody],
    controller.recordEscaped
  )
  router.post(
    '/executions/:id/machine-scan',
    [...guard, guardExecScan],
    controller.machineScan
  )
  router.get('/reviews', [...guard, guardExecReadQuery], controller.listReviews)
  router.get('/review-findings', [...guard, orgScope], controller.listFindings)
  router.get(
    '/review-findings/:id',
    [...guard, guardFinding],
    controller.retrieveFinding
  )
  router.patch(
    '/review-findings/:id',
    [...guard, guardFinding],
    controller.updateFinding
  )
  router.post(
    '/corrections',
    [...guard, guardCorrectionBody],
    controller.createCorrection
  )
  router.get(
    '/reports/:reportId/work',
    [...guard, guardReport],
    controller.classifyReport
  )

  return router
}
