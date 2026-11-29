import type { NextFunction, Request, Response } from 'express'

import { authorizeProjectsScope } from '../../http/scoped-auth.js'
import { sendProjectsError } from '../../http/result.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import type { ProjectRow } from '../projects/projects.serializers.js'
import * as grants from './client-grants.repository.js'
import type { ClientGrantRow } from './client-grants.serializers.js'

type ResolvedProject = {
  organizationId: string
  tenantId: string
  project: ProjectRow
}

type ContactPortalAccess = {
  contactId: string
  billingCustomerId: string
  capabilities: ReadonlySet<string>
}

type ContactAccessResolver = (
  req: Request,
  scope: { organizationId: string; tenantId: string; projectId: string }
) => Promise<ContactPortalAccess | null>

type PortalActor =
  | {
      grant: ClientGrantRow
      portalUserId: string
    }
  | {
      contact: ContactPortalAccess
      portalUserId: string
    }

type PortalContext = ResolvedProject & PortalActor

/**
 * The host service authenticates before either portal resolves its live grant
 * for the tenant and project. Missing projects and grants receive the same 404.
 */
function requirePortalActor(
  notFound:
    'projects/client-grant-not-found' | 'projects/portal-access-not-found',
  resolveActor: (
    req: Request,
    project: ResolvedProject
  ) => Promise<PortalActor | null>,
  requireUserHeader = false
) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const decision = await authorizeProjectsScope(
      req,
      'projects.platform.manage'
    )
    if (!decision.ok)
      return sendProjectsError(
        res,
        decision.reason === 'forbidden'
          ? 'projects/forbidden'
          : 'projects/unauthorized'
      )
    if (requireUserHeader && !req.header('x-user-id')?.trim())
      return sendProjectsError(res, 'projects/unauthorized')

    const { organizationId, projectId } = req.params
    if (typeof organizationId !== 'string' || typeof projectId !== 'string')
      return sendProjectsError(res, notFound)

    const tenant = await tenants.resolveTenant(organizationId)
    if (!tenant) return sendProjectsError(res, notFound)

    const project = await projects.resolveProject(tenant.id, projectId)
    if (!project) return sendProjectsError(res, notFound)

    const scope = { organizationId, tenantId: tenant.id, project }
    const actor = await resolveActor(req, scope)
    if (!actor) return sendProjectsError(res, notFound)
    res.locals.portal = { ...scope, ...actor } satisfies PortalContext
    next()
  }
}

export const requirePortalGrant = requirePortalActor(
  'projects/client-grant-not-found',
  async (req, { tenantId, project }) => {
    const portalUserId = req.header('x-user-id')?.trim()
    if (!portalUserId) return null
    const grant = await grants.resolveActiveGrant(
      tenantId,
      project.id,
      portalUserId
    )
    return grant ? { grant, portalUserId } : null
  },
  true
)

export function requireContactPortalAccess(
  resolveAccess: ContactAccessResolver,
  portalUserId: string
) {
  return requirePortalActor(
    'projects/portal-access-not-found',
    async (req, { organizationId, tenantId, project }) => {
      const contact = await resolveAccess(req, {
        organizationId,
        tenantId,
        projectId: project.id,
      })
      return contact ? { contact, portalUserId } : null
    }
  )
}

export function portalContext(res: Response): PortalContext {
  return res.locals.portal as PortalContext
}

export type PortalScopeInput = {
  organizationId: string
  tenantId: string
  projectId: string
} & PortalActor

export function portalScope(context: PortalContext): PortalScopeInput {
  const { project, ...scope } = context
  return { ...scope, projectId: project.id }
}
