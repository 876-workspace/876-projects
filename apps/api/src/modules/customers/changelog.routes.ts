import type { NextFunction, Request, Response, Router } from 'express'

import type { CustomersRouterHelpers } from './kernel/host.js'
import { sendProjectsError, sendProjectsResult } from './kernel/result.js'
import type { ChangelogService } from './changelog.service.js'
import { createRequireManageScope } from './route-auth.js'

function readHeader(req: Request, name: string): string | null {
  const value = req.header(name)
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function readParam(req: Request, key: string): string | null {
  const raw = req.params[key]
  const single = Array.isArray(raw) ? raw[0] : raw
  if (typeof single !== 'string') return null
  const trimmed = single.trim()
  return trimmed.length > 0 ? trimmed : null
}

function readLocalsOrgId(res: Response, key: 'session' | 'projectsAuth'): string | null {
  const locals = res.locals as Record<string, unknown> | undefined
  if (!locals || typeof locals !== 'object') return null
  const entry = locals[key]
  if (!entry || typeof entry !== 'object') return null
  const org = (entry as Record<string, unknown>).organizationId
  if (typeof org !== 'string') return null
  const trimmed = org.trim()
  return trimmed.length > 0 ? trimmed : null
}

function resolveOrganizationId(req: Request, res: Response): string | null {
  return (
    readParam(req, 'organizationId') ??
    readLocalsOrgId(res, 'session') ??
    readLocalsOrgId(res, 'projectsAuth') ??
    readHeader(req, 'x-organization-id') ??
    readHeader(req, 'x-876-organization-id')
  )
}

function wrapAsync(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    void handler(req, res, next).catch(next)
  }
}

export function mountChangelogRoutes(
  router: Router,
  helpers: CustomersRouterHelpers,
  service: ChangelogService
): Router {
  const read = createRequireManageScope(helpers.authorizeProjectsScope, 'read')
  const gate = helpers.requireModules('customers')

  router.get(
    '/engagements/:engagementId/changelog',
    read,
    gate,
    wrapAsync(async (req, res) => {
      const organizationId = resolveOrganizationId(req, res)
      if (!organizationId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: 'organizationId',
          description: 'Missing organization context.',
        })
        return
      }
      const engagementId = readParam(req, 'engagementId')
      if (!engagementId) {
        sendProjectsError(res, 'projects/invalid-request', {
          param: 'engagementId',
          description: 'Missing engagementId parameter.',
        })
        return
      }
      sendProjectsResult(
        res,
        await service.getEngagementChangelog(
          organizationId,
          engagementId,
          req.query
        ),
        200
      )
    })
  )

  return router
}
