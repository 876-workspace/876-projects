import { Router, type Request } from 'express'
import { prisma } from '../../db/index.js'
import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { guardIssue } from '../delivery/delivery.access.js'
import { requireProjectAccessVia } from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
import * as controller from './development-links.controller.js'

async function projectIdForDevLink(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return null
  const link = await prisma.workItemDevelopmentLink.findFirst({
    where: { tenantId: tenant.id, id: String(req.params.id ?? '') },
    select: { workItem: { select: { projectId: true } } },
  })
  return link?.workItem?.projectId ?? null
}

export function createDevelopmentLinksRouter(): Router {
  const router = Router({ mergeParams: true })
  const guardLink = requireProjectAccessVia(projectIdForDevLink)
  router.get(
    '/issues/:issueRef/development-links',
    [requireInternalKey, requireModules('issues'), guardIssue],
    controller.list
  )
  router.post(
    '/issues/:issueRef/development-links',
    [requireInternalKey, requireModules('issues'), guardIssue],
    controller.create
  )
  router.patch(
    '/development-links/:id',
    [requireInternalKey, requireModules('issues'), guardLink],
    controller.update
  )
  router.delete(
    '/development-links/:id',
    [requireInternalKey, requireModules('issues'), guardLink],
    controller.remove
  )
  return router
}
