import type { NextFunction, Request, RequestHandler, Response } from 'express'
import { sendProjectsError } from '../../http/result.js'
import { SessionIdentityUnavailable } from '../../platform/identity-unavailable.js'
import { prisma } from '../../db/index.js'
import { resolveIssueTeamIdentity } from '../issues/issue-team-authorization.js'
import {
  canEditTeamIssue,
  canReadTeamIssue,
  TeamOperationError,
} from '../teams/index.js'
import * as projects from '../projects/index.js'

function param(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

/** Project Docs require read (or, for writes, edit) access to every Team sharing that Docs container. */
export function docsTeamAuthorization(): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const identity = await resolveIssueTeamIdentity(req, res)
      if (!identity) return next()

      const projectRef = param(req.params.projectId)
      if (!projectRef) return next()
      const project = await projects.resolveProject(
        identity.tenantId,
        projectRef
      )
      if (!project)
        return sendProjectsError(res, 'projects/docs-page-not-found')

      const associations = await prisma.projectTeam.findMany({
        where: { tenantId: identity.tenantId, projectId: project.id },
        select: { teamId: true },
        orderBy: { teamId: 'asc' },
      })
      if (
        associations.length === 0 &&
        identity.flags.has('projects_issue_team_required')
      )
        return sendProjectsError(res, 'projects/docs-page-not-found')

      const canAccess =
        req.method === 'GET' ? canReadTeamIssue : canEditTeamIssue
      for (const association of associations) {
        if (!(await canAccess(identity.principal, association.teamId)))
          return sendProjectsError(res, 'projects/docs-page-not-found')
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
