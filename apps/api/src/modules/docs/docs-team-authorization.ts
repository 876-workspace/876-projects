import type { NextFunction, Request, RequestHandler, Response } from 'express'
import { isOperatorRead } from '../../http/authority.js'
import { sendProjectsError } from '../../http/result.js'
import { getSessionPrincipal } from '../../http/session-auth.js'
import { SessionIdentityUnavailable } from '../../platform/identity-unavailable.js'
import { loadCoreTeamPeople } from '../../platform/team-identity.js'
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
      if (!identity) {
        const membershipId = req.header('x-actor-membership-id')?.trim()
        const organizationId = param(req.params.organizationId)
        if (
          membershipId &&
          organizationId &&
          !res.locals.projectsDelegation &&
          !getSessionPrincipal(res) &&
          !isOperatorRead(req, res)
        ) {
          const people = await loadCoreTeamPeople(organizationId)
          const matches = people.filter(
            (person) => person.membershipId === membershipId
          )
          if (matches.length !== 1 || !matches[0]!.projectsAccess) {
            throw new SessionIdentityUnavailable()
          }
          ;(res.locals as Record<string, unknown>)[ATTESTED_DOCS_USER_ID] =
            matches[0]!.userId
        }
        return next()
      }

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
export const EDITABLE_DOCS_PROJECT_IDS = 'editableDocsProjectIds'
/** The user a service key attested through its membership; used only to apply project membership, never to attest a person. */
export const ATTESTED_DOCS_USER_ID = 'attestedDocsUserId'

/**
 * Organization-level Docs & knowledge routes: the same Team rule as
 * {@link docsTeamAuthorization}, applied to every Project. Sets
 * `res.locals.readableDocsProjectIds` to the ids of the Projects the caller
 * may read, and on non-GET requests also sets `res.locals.editableDocsProjectIds`
 * to the ids of the Projects the caller may edit. Leaves both unset when Team
 * access is not enforced (or for non-person service/worker credentials).
 */
export function organizationDocsTeamAuthorization(): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const identity = await resolveIssueTeamIdentity(req, res)
      if (!identity) {
        const membershipId = req.header('x-actor-membership-id')?.trim()
        const organizationId = param(req.params.organizationId)
        if (
          membershipId &&
          organizationId &&
          !res.locals.projectsDelegation &&
          !getSessionPrincipal(res) &&
          !isOperatorRead(req, res)
        ) {
          const people = await loadCoreTeamPeople(organizationId)
          const matches = people.filter(
            (person) => person.membershipId === membershipId
          )
          if (matches.length !== 1 || !matches[0]!.projectsAccess) {
            throw new SessionIdentityUnavailable()
          }
          ;(res.locals as Record<string, unknown>)[ATTESTED_DOCS_USER_ID] =
            matches[0]!.userId
        }
        return next()
      }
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
      const isWrite = req.method !== 'GET'
      const readable = new Set<string>()
      const editable = isWrite ? new Set<string>() : null
      const teamReadable = new Map<string, boolean>()
      const teamEditable = new Map<string, boolean>()
      for (const { id } of projectRows) {
        const teams = teamsByProject.get(id) ?? []
        if (
          teams.length === 0 &&
          identity.flags.has('projects_issue_team_required')
        )
          continue
        let allowedRead = true
        for (const teamId of teams) {
          if (!teamReadable.has(teamId))
            teamReadable.set(
              teamId,
              await canReadTeamIssue(identity.principal, teamId)
            )
          if (!teamReadable.get(teamId)) {
            allowedRead = false
            break
          }
        }
        if (allowedRead) readable.add(id)
        if (editable) {
          let allowedEdit = allowedRead
          if (allowedEdit) {
            for (const teamId of teams) {
              if (!teamEditable.has(teamId))
                teamEditable.set(
                  teamId,
                  await canEditTeamIssue(identity.principal, teamId)
                )
              if (!teamEditable.get(teamId)) {
                allowedEdit = false
                break
              }
            }
          }
          if (allowedEdit) editable.add(id)
        }
      }
      ;(res.locals as Record<string, unknown>)[READABLE_DOCS_PROJECT_IDS] =
        readable
      ;(res.locals as Record<string, unknown>)[ATTESTED_DOCS_USER_ID] =
        identity.userId
      if (editable)
        (res.locals as Record<string, unknown>)[EDITABLE_DOCS_PROJECT_IDS] =
          editable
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
