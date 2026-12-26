import { Router, type Request, type RequestHandler } from 'express'
import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { sendProjectsError } from '../../http/result.js'
import {
  attachOrganizationProjectScope,
  requireProjectAccessVia,
} from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
import * as controller from './work-handoffs.controller.js'
import {
  findBriefProjectId,
  findHandoffProjectId,
} from './work-handoffs.repository.js'

async function projectIdForHandoffParam(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return null
  return findHandoffProjectId(tenant.id, String(req.params.handoffId ?? ''))
}

/** The first Brief decides here; the service checks the project of every Brief. */
async function projectIdForCreateBody(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenant = await tenants.resolveTenant(organizationId)
  const briefIds = (req.body as { briefIds?: unknown } | undefined)?.briefIds
  const first: unknown = Array.isArray(briefIds) ? briefIds[0] : null
  if (!tenant || typeof first !== 'string') return null
  return findBriefProjectId(tenant.id, first.trim())
}

/** A delegated worker does its own Brief; it never hands work to someone else. */
const refuseDelegatedWorker: RequestHandler = (_req, res, next) => {
  if (res.locals.projectsDelegation)
    return sendProjectsError(res, 'projects/forbidden')
  next()
}

export function createWorkHandoffsRouter(): Router {
  const router = Router({ mergeParams: true })
  const auth = [requireInternalKey, requireModules('delivery')]
  const notFound = { notFoundCode: 'projects/work-handoff-not-found' } as const
  const guardRead = requireProjectAccessVia(
    projectIdForHandoffParam,
    'read',
    notFound
  )
  const write = [
    ...auth,
    refuseDelegatedWorker,
    requireProjectAccessVia(projectIdForHandoffParam, 'write', notFound),
  ]

  router.post(
    '/delivery/work-handoffs',
    [
      ...auth,
      refuseDelegatedWorker,
      requireProjectAccessVia(projectIdForCreateBody, 'write', {
        notFoundCode: 'projects/brief-not-found',
      }),
    ],
    controller.create
  )
  router.get(
    '/delivery/work-handoffs',
    [...auth, attachOrganizationProjectScope()],
    controller.list
  )
  router.get(
    '/delivery/work-handoffs/outside',
    [...auth, attachOrganizationProjectScope()],
    controller.listOutside
  )
  router.post(
    '/delivery/work-handoffs/outside/identify',
    [...auth, refuseDelegatedWorker, attachOrganizationProjectScope()],
    controller.identifyOutside
  )
  router.get(
    '/delivery/work-handoffs/:handoffId',
    [...auth, guardRead],
    controller.retrieve
  )
  router.post(
    '/delivery/work-handoffs/:handoffId/key',
    write,
    controller.replaceKey
  )
  router.post(
    '/delivery/work-handoffs/:handoffId/key/revoke',
    write,
    controller.revokeKey
  )
  router.post(
    '/delivery/work-handoffs/:handoffId/close',
    write,
    controller.close
  )
  return router
}
