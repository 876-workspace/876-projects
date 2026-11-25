import type { NextFunction, Request, RequestHandler, Response } from 'express'
import { getSessionPrincipal } from '../../http/session-auth.js'
import {
  hasNoPersonTeamIdentity,
  isOperatorRead,
} from '../../http/authority.js'
import { sendProjectsError } from '../../http/result.js'
import { prisma } from '../../db/index.js'
import { SessionIdentityUnavailable } from '../../platform/identity-unavailable.js'
import {
  loadCoreTeamPeople,
  resolveTeamFlags,
  teamPrincipal,
} from '../../platform/team-identity.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import {
  canCommentTeamIssue,
  canCreateIssueForTeam,
  canEditTeamIssue,
  canMoveTeamIssue,
  canReadTeamIssue,
  listReadableTeamIds,
  TeamOperationError,
} from '../teams/index.js'
import * as issues from './issues.service.js'

export type IssueTeamAccessContext = {
  readableTeamIds: string[]
}

export type IssueTeamIdentity = {
  organizationId: string
  tenantId: string
  /** The Core user behind the verified membership. */
  userId: string
  principal: ReturnType<typeof teamPrincipal>
  flags: Awaited<ReturnType<typeof resolveTeamFlags>>
}

export async function canBulkEditIssue(
  identity: IssueTeamIdentity,
  issue: { teamId?: string | null }
): Promise<boolean> {
  return Boolean(
    issue.teamId && (await canEditTeamIssue(identity.principal, issue.teamId))
  )
}

export function bulkIssueTeamAuthorization(): RequestHandler {
  return async (req, res, next) => {
    try {
      const identity = await resolveIssueTeamIdentity(req, res)
      if (identity)
        (res.locals as Record<string, unknown>).bulkIssueTeamIdentity = identity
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

function routeParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

export async function resolveIssueTeamIdentity(
  req: Request,
  res: Response
): Promise<IssueTeamIdentity | null> {
  if (isOperatorRead(req, res)) return null
  const session = getSessionPrincipal(res)
  if (!session && hasNoPersonTeamIdentity(req, res)) return null
  const organizationId = routeParam(req.params.organizationId)
  if (!organizationId) return null
  const flags = await resolveTeamFlags(organizationId)
  if (!flags.has('projects_team_access_enforcement')) return null
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return null
  const people = await loadCoreTeamPeople(organizationId)
  const membershipId = req.header('x-actor-membership-id')?.trim()
  const matches = session
    ? people.filter((person) => person.userId === session.userId)
    : people.filter((person) => person.membershipId === membershipId)
  if (matches.length !== 1 || !matches[0].projectsAccess)
    throw new SessionIdentityUnavailable()
  return {
    organizationId,
    tenantId: tenant.id,
    userId: matches[0].userId,
    principal: teamPrincipal(tenant.id, matches[0]),
    flags,
  }
}

function denied(res: Response) {
  return sendProjectsError(res, 'projects/issue-not-found')
}

async function leadTeamId(tenantId: string, projectRef: unknown) {
  if (typeof projectRef !== 'string' || !projectRef) return null
  const project = await projects.resolveProject(tenantId, projectRef)
  if (!project) return null
  const lead = await prisma.projectTeam.findFirst({
    where: { tenantId, projectId: project.id, role: 'lead' },
    select: { teamId: true },
  })
  return lead?.teamId ?? null
}

function permissionFor(req: Request): 'read' | 'edit' | 'comment' {
  if (req.method === 'GET') return 'read'
  if (req.baseUrl.endsWith('/comments')) return 'comment'
  return 'edit'
}

/** Shared Team authorization for Issue reads and nested resource routes. */
export function issueTeamAuthorization(): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const identity = await resolveIssueTeamIdentity(req, res)
      if (!identity) return next()
      const issueRef = routeParam(req.params.issueRef)
      if (!issueRef) {
        if (
          req.method === 'POST' &&
          req.path === '/' &&
          identity.flags.has('projects_issue_team_required') &&
          !req.body?.teamId
        )
          return sendProjectsError(res, 'projects/team-required')
        if (req.method === 'POST' && req.path === '/') {
          ;(res.locals as Record<string, unknown>).issueTeamIdentity = identity
          // Without an explicit Team, allocation uses the Project's lead Team.
          const teamId = req.body?.teamId
            ? String(req.body.teamId)
            : await leadTeamId(identity.tenantId, req.body?.projectId)
          if (
            teamId &&
            !(await canCreateIssueForTeam(identity.principal, teamId))
          )
            return denied(res)
        }
        if (req.method === 'GET') {
          const readableTeamIds = await listReadableTeamIds(identity.principal)
          ;(res.locals as Record<string, unknown>).issueTeamAccess = {
            readableTeamIds,
          } satisfies IssueTeamAccessContext
        }
        return next()
      }

      const issue = await issues.resolveIssue(identity.tenantId, issueRef)
      if (!issue || !issue.teamId) return denied(res)
      const permission = permissionFor(req)
      const canAccess =
        permission === 'read'
          ? await canReadTeamIssue(identity.principal, issue.teamId)
          : permission === 'comment'
            ? await canCommentTeamIssue(identity.principal, issue.teamId)
            : await canEditTeamIssue(identity.principal, issue.teamId)
      if (!canAccess) return denied(res)

      if (
        req.method === 'PATCH' &&
        req.baseUrl.endsWith('/issues') &&
        req.body?.teamId &&
        req.body.teamId !== issue.teamId &&
        !(await canMoveTeamIssue(
          identity.principal,
          issue.teamId,
          String(req.body.teamId)
        ))
      )
        return denied(res)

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
 * Read check for an Issue's nested resources (for example Comment reactions)
 * outside the Issue router: the same Team read policy `issueTeamAuthorization`
 * applies to GET requests. Throws SessionIdentityUnavailable or
 * TeamOperationError like the middleware; callers map them.
 */
export async function canReadIssueForRequest(
  req: Request,
  res: Response,
  issueId: string
): Promise<boolean> {
  const identity = await resolveIssueTeamIdentity(req, res)
  if (!identity) return true
  const issue = await issues.resolveIssue(identity.tenantId, issueId)
  if (!issue || !issue.teamId) return false
  return canReadTeamIssue(identity.principal, issue.teamId)
}
