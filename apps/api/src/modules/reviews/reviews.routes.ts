import { Router } from 'express'
import { prisma } from '../../db/index.js'
import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { guardReport } from '../delivery/delivery.access.js'
import { requireProjectAccessVia } from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
import * as controller from './reviews.controller.js'

async function projectIdForExecutionParam(
  req: import('express').Request,
  organizationId: string
): Promise<string | null> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return null
  const exec = await prisma.execution.findFirst({
    where: { tenantId: tenant.id, id: String(req.params.id ?? '') },
    select: { run: { select: { projectId: true } } },
  })
  return exec?.run?.projectId ?? null
}

async function projectIdForFindingParam(
  req: import('express').Request,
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

export function createReviewsRouter() {
  const router = Router({ mergeParams: true })
  const guard = [requireInternalKey, requireModules('delivery')]
  const guardFinding = requireProjectAccessVia(projectIdForFindingParam)
  const guardExecScan = requireProjectAccessVia(
    projectIdForExecutionParam,
    'write'
  )

  router.post('/reviews', guard, controller.submit)
  router.get('/reviews/quality', guard, controller.quality)
  router.get('/reviews/patterns', guard, controller.patterns)
  router.get('/reviews/unreviewed', guard, controller.unreviewed)
  router.post('/escaped-defects', guard, controller.recordEscaped)
  router.post(
    '/executions/:id/machine-scan',
    [...guard, guardExecScan],
    controller.machineScan
  )
  router.get('/reviews', guard, controller.listReviews)
  router.get('/review-findings', guard, controller.listFindings)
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
  router.post('/corrections', guard, controller.createCorrection)
  router.get(
    '/reports/:reportId/work',
    [...guard, guardReport],
    controller.classifyReport
  )

  return router
}
