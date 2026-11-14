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

export const READABLE_DOCS_PROJECT_IDS = 'readableDocsProjectIds'

/**
 * Organization-level Docs reads: the same Team rule as {@link docsTeamAuthorization},
 * applied to every Project. Sets `res.locals.readableDocsProjectIds` to the ids of
 * the Projects the caller may read, or leaves it unset when Team access is not enforced.
 */
export function organizationDocsTeamAuthorization(): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const identity = await resolveIssueTeamIdentity(req, res)
      if (!identity) return next()
      const associations = await prisma.projectTeam.findMany({
        where: { tenantId: identity.tenantId },
        select: { projectId: true, teamId: true },
        orderBy: [{ projectId: 'asc' }, { teamId: 'asc' }],
      })
      const teamsByProject = new Map<string, string[]>()
      for (const { projectId, teamId } of associations)
        teamsByProject.set(projectId, [
          ...(teamsByProject.get(projectId) ?? []),
          teamId,
        ])
      const projectRows = await prisma.project.findMany({
        where: { tenantId: identity.tenantId },
        select: { id: true },
      })
      const readable = new Set<string>()
      const teamReadable = new Map<string, boolean>()
      for (const { id } of projectRows) {
        const teams = teamsByProject.get(id) ?? []
        if (
          teams.length === 0 &&
          identity.flags.has('projects_issue_team_required')
        )
          continue
        let allowed = true
        for (const teamId of teams) {
          if (!teamReadable.has(teamId))
            teamReadable.set(
              teamId,
              await canReadTeamIssue(identity.principal, teamId)
            )
          if (!teamReadable.get(teamId)) {
            allowed = false
            break
          }
        }
        if (allowed) readable.add(id)
      }
      ;(res.locals as Record<string, unknown>)[READABLE_DOCS_PROJECT_IDS] =
        readable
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
