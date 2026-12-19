import type { NextFunction, Request, RequestHandler, Response } from 'express'

import { prisma } from '../../db/index.js'
import type { ProjectsErrorCode } from '../../http/errors.js'
import { sendProjectsError } from '../../http/result.js'
import { SessionIdentityUnavailable } from '../../platform/identity-unavailable.js'
import { resolveTeamFlags } from '../../platform/team-identity.js'
import * as projects from '../projects/index.js'
import {
  ATTESTED_DOCS_USER_ID,
  EDITABLE_DOCS_PROJECT_IDS,
  evaluateProjectAccess,
  getAccessibleProjectScope,
  PROJECT_ACCESS_SCOPE,
  READABLE_DOCS_PROJECT_IDS,
  RESOLVED_PROJECT_ACTOR,
  resolveProjectActor,
  type KnowledgeActor,
} from '../software/project-access.js'
import { TeamOperationError } from '../teams/index.js'
import * as tenants from '../tenants/index.js'

export {
  ATTESTED_DOCS_USER_ID,
  EDITABLE_DOCS_PROJECT_IDS,
  READABLE_DOCS_PROJECT_IDS,
}

function param(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

/**
 * The actor a reference read is judged as: a Run-bound agent reading another
 * project reads with its launcher's access, never beyond it. An agent with no
 * launcher, a denied launcher or a write stays bound to its Run project.
 */
export function launcherReader(
  actor: KnowledgeActor,
  projectId: string,
  access: 'read' | 'write'
): KnowledgeActor {
  if (
    access !== 'read' ||
    actor.kind !== 'agent' ||
    !actor.delegatedProjectId ||
    actor.delegatedProjectId === projectId ||
    actor.reachesLauncherProjects ||
    !actor.launcher ||
    actor.launcher.denied
  )
    return actor
  return { ...actor, reachesLauncherProjects: true }
}

/**
 * Project Docs and project-scoped knowledge routes: delegates to the one
 * project access function (project visibility, unified roster, Team grants,
 * admin/member/guest rules, and agent/Run limits). Always enforced (no flag).
 */
export function docsTeamAuthorization(
  options: {
    access?: 'read' | 'write'
    notFoundCode?: ProjectsErrorCode
    /**
     * Reference reads (Phase 13): a Run-bound worker reads another project's
     * references with its launching person's read access. Writes and every
     * other route keep the worker on its Run project.
     */
    launcherReads?: boolean
  } = {}
): RequestHandler {
  const notFoundCode: ProjectsErrorCode =
    options.notFoundCode ?? 'projects/docs-page-not-found'
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const organizationId = param(req.params.organizationId)
      const projectRef = param(req.params.projectId)
      if (!organizationId || !projectRef) return next()

      const tenant = await tenants.resolveTenant(organizationId)
      const actor = await resolveProjectActor(req, res, tenant?.id ?? null)
      if (!tenant) return sendProjectsError(res, notFoundCode)

      const project = await projects.resolveProject(tenant.id, projectRef)
      if (!project) return sendProjectsError(res, notFoundCode)

      const hasVisibility =
        'visibility' in project && typeof project.visibility === 'string'
      const isPlainService =
        !actor.denied &&
        actor.kind === 'service' &&
        !actor.userId &&
        !actor.attestedUserId &&
        !actor.membershipId &&
        !actor.readableProjectIds &&
        !actor.editableProjectIds
      const row = hasVisibility
        ? {
            id: project.id,
            tenantId: tenant.id,
            visibility: project.visibility as string,
          }
        : isPlainService
          ? {
              id: project.id,
              tenantId: tenant.id,
              visibility: 'organization',
            }
          : await prisma.project.findFirst({
              where: { tenantId: tenant.id, id: project.id },
              select: { id: true, tenantId: true, visibility: true },
            })
      if (!row) return sendProjectsError(res, notFoundCode)

      // Preserve the optional `projects_issue_team_required` policy when enabled
      // for non-admin human callers on unscoped projects.
      if (
        actor.teamPrincipal &&
        !actor.isAdmin &&
        actor.kind !== 'agent'
      ) {
        const flags = await resolveTeamFlags(organizationId)
        if (flags.has('projects_issue_team_required')) {
          const teamCount = await prisma.projectTeam.count({
            where: { tenantId: tenant.id, projectId: row.id },
          })
          if (teamCount === 0) return sendProjectsError(res, notFoundCode)
        }
      }

      const access =
        options.access ??
        (req.method === 'GET' || req.method === 'HEAD' ? 'read' : 'write')
      const reader = options.launcherReads
        ? launcherReader(actor, row.id, access)
        : actor
      if (reader !== actor)
        (res.locals as Record<string, unknown>)[RESOLVED_PROJECT_ACTOR] = reader
      const decision = await evaluateProjectAccess(row, reader, access, {
        notFoundCode,
      })
      if (!decision.allowed) {
        return sendProjectsError(res, decision.error.code)
      }
      next()
    } catch (error) {
      if (error instanceof SessionIdentityUnavailable)
        return sendProjectsError(res, 'projects/identity-unavailable')
      if (error instanceof TeamOperationError)
        return sendProjectsError(res, error.code)
      next(error)
    }
  }
}

/**
 * Organization-level Docs & knowledge routes: uses the one project access
 * function across every project in the tenant. Populates
 * `res.locals.readableDocsProjectIds` and (for writes)
 * `res.locals.editableDocsProjectIds` when the caller is scoped.
 */
export function organizationDocsTeamAuthorization(): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const organizationId = param(req.params.organizationId)
      if (!organizationId) return next()

      const tenant = await tenants.resolveTenant(organizationId)
      const actor = await resolveProjectActor(req, res, tenant?.id ?? null)
      if (!tenant) return next()

      const scope = await getAccessibleProjectScope(tenant.id, actor)
      const locals = res.locals as Record<string, unknown>
      locals[PROJECT_ACCESS_SCOPE] = scope

      if (!scope.unrestricted) {
        let readable = scope.readableIds
        let editable = scope.writableIds
        if (actor.teamPrincipal && !actor.isAdmin) {
          const flags = await resolveTeamFlags(organizationId)
          if (flags.has('projects_issue_team_required')) {
            const attached = await prisma.projectTeam.findMany({
              where: { tenantId: tenant.id },
              select: { projectId: true },
            })
            const withTeams = new Set(attached.map((row) => row.projectId))
            readable = new Set(
              [...readable].filter((id) => withTeams.has(id))
            )
            editable = new Set(
              [...editable].filter((id) => withTeams.has(id))
            )
          }
        }
        locals[READABLE_DOCS_PROJECT_IDS] = readable
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          locals[EDITABLE_DOCS_PROJECT_IDS] = editable
        }
      }
      next()
    } catch (error) {
      if (error instanceof SessionIdentityUnavailable)
        return sendProjectsError(res, 'projects/identity-unavailable')
      if (error instanceof TeamOperationError)
        return sendProjectsError(res, error.code)
      next(error)
    }
  }
}
