import type { NextFunction, Request, RequestHandler, Response } from 'express'

import { prisma } from '../../db/index.js'
import { sendProjectsError } from '../../http/result.js'
import { SessionIdentityUnavailable } from '../../platform/identity-unavailable.js'
import {
  resolveTeamFlags,
  type CoreTeamPerson,
} from '../../platform/team-identity.js'
import * as projects from '../projects/index.js'
import {
  evaluateProjectAccess,
  getAccessibleProjectScope,
  resolveProjectActor,
  type KnowledgeActor,
} from '../software/project-access.js'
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
  readableProjectIds?: string[]
  readableTeamIds?: string[]
  allowUnassignedWorkspace?: boolean
  requireTeam?: boolean
}

export type IssueTeamIdentity = {
  organizationId: string
  tenantId: string
  /** The Core user behind the verified membership, when known. */
  userId: string | null
  actor: KnowledgeActor
  principal: NonNullable<KnowledgeActor['teamPrincipal']> | null
  flags: Awaited<ReturnType<typeof resolveTeamFlags>>
}

function routeParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

function denied(res: Response) {
  return sendProjectsError(res, 'projects/issue-not-found')
}

async function loadProjectAccessRow(tenantId: string, projectId: string) {
  return prisma.project.findFirst({
    where: { tenantId, id: projectId },
    select: { id: true, tenantId: true, visibility: true },
  })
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
  if (req.method === 'GET' || req.method === 'HEAD') return 'read'
  if (req.baseUrl.endsWith('/comments')) return 'comment'
  return 'edit'
}

/**
 * Resolves the unified access identity for Issue routes. Always enforced
 * (the legacy `projects_team_access_enforcement` flag has been removed).
 */
export async function resolveIssueTeamIdentity(
  req: Request,
  res: Response
): Promise<IssueTeamIdentity | null> {
  const organizationId = routeParam(req.params.organizationId)
  if (!organizationId) return null
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return null
  const actor = await resolveProjectActor(req, res, tenant.id)
  if (
    actor.kind === 'service' &&
    !actor.userId &&
    !actor.attestedUserId &&
    !actor.membershipId &&
    !actor.denied
  ) {
    return null
  }
  const flags =
    actor.teamPrincipal && !actor.isAdmin && actor.kind !== 'agent'
      ? await resolveTeamFlags(organizationId)
      : new Set<never>()
  return {
    organizationId,
    tenantId: tenant.id,
    userId: actor.userId ?? actor.attestedUserId ?? null,
    actor,
    principal: actor.teamPrincipal ?? null,
    flags,
  }
}

export async function canBulkEditIssue(
  identity: IssueTeamIdentity,
  issue: { projectId?: string | null; teamId?: string | null }
): Promise<boolean> {
  if (identity.actor.denied) return false
  if (identity.actor.isAdmin && identity.actor.memberType === 'member')
    return true
  if (issue.projectId) {
    const project = await loadProjectAccessRow(
      identity.tenantId,
      issue.projectId
    )
    if (!project) return false
    const decision = await evaluateProjectAccess(
      project,
      identity.actor,
      'write'
    )
    if (!decision.allowed) return false
  }
  if (issue.teamId && identity.principal && identity.actor.kind !== 'agent') {
    if (!(await canEditTeamIssue(identity.principal, issue.teamId)))
      return false
  }
  if (!issue.projectId && !issue.teamId) {
    if (
      identity.actor.delegatedProjectId ||
      (identity.actor.memberType && identity.actor.memberType !== 'member')
    )
      return false
  }
  return true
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

/**
 * Shared project + Team authorization for Issue reads, search, writes, moves,
 * and nested resource routes (comments, custom fields, relations, events, etc.).
 * Backed by the one project access function; hidden projects and issues always
 * appear as not found, never locked.
 */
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
          !identity.actor.isAdmin &&
          !req.body?.teamId
        )
          return sendProjectsError(res, 'projects/team-required')

        if (req.method === 'POST' && req.path === '/') {
          ;(res.locals as Record<string, unknown>).issueTeamIdentity = identity
          if (req.body?.projectId) {
            const targetProject = await projects.resolveProject(
              identity.tenantId,
              String(req.body.projectId)
            )
            const projectRow = targetProject
              ? await loadProjectAccessRow(identity.tenantId, targetProject.id)
              : null
            if (!projectRow) return denied(res)
            const decision = await evaluateProjectAccess(
              projectRow,
              identity.actor,
              'write',
              { notFoundCode: 'projects/issue-not-found' }
            )
            if (!decision.allowed)
              return sendProjectsError(res, decision.error.code)
          } else if (
            !req.body?.teamId &&
            (identity.actor.delegatedProjectId ||
              (identity.actor.memberType &&
                identity.actor.memberType !== 'member'))
          ) {
            return denied(res)
          }

          if (
            identity.principal &&
            !identity.actor.isAdmin &&
            identity.actor.kind !== 'agent'
          ) {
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
        }

        if (req.method === 'GET' || req.method === 'HEAD') {
          const projectScope = await getAccessibleProjectScope(
            identity.tenantId,
            identity.actor
          )
          const requireTeam =
            !identity.actor.isAdmin &&
            identity.flags.has('projects_issue_team_required')
          const readableTeamIds =
            identity.principal &&
            !identity.actor.isAdmin &&
            identity.actor.kind !== 'agent'
              ? await listReadableTeamIds(identity.principal)
              : undefined
          const allowUnassignedWorkspace =
            !identity.actor.denied &&
            !identity.actor.delegatedProjectId &&
            (identity.actor.memberType ?? 'member') === 'member'
          if (!projectScope.unrestricted || readableTeamIds !== undefined) {
            ;(res.locals as Record<string, unknown>).issueTeamAccess = {
              ...(projectScope.unrestricted
                ? {}
                : { readableProjectIds: [...projectScope.readableIds] }),
              ...(readableTeamIds !== undefined ? { readableTeamIds } : {}),
              allowUnassignedWorkspace,
              requireTeam,
            } satisfies IssueTeamAccessContext
          }
        }
        return next()
      }

      const issue = await issues.resolveIssue(identity.tenantId, issueRef)
      if (!issue) return denied(res)

      const permission = permissionFor(req)
      const projectAccessMode = permission === 'read' ? 'read' : 'write'

      if (issue.projectId) {
        const projectRow = await loadProjectAccessRow(
          identity.tenantId,
          issue.projectId
        )
        if (!projectRow) return denied(res)
        const decision = await evaluateProjectAccess(
          projectRow,
          identity.actor,
          projectAccessMode,
          { notFoundCode: 'projects/issue-not-found' }
        )
        if (!decision.allowed)
          return sendProjectsError(res, decision.error.code)
      }

      if (
        issue.teamId &&
        identity.principal &&
        !identity.actor.isAdmin &&
        identity.actor.kind !== 'agent'
      ) {
        const canAccessTeam =
          permission === 'read'
            ? await canReadTeamIssue(identity.principal, issue.teamId)
            : permission === 'comment'
              ? await canCommentTeamIssue(identity.principal, issue.teamId)
              : await canEditTeamIssue(identity.principal, issue.teamId)
        if (!canAccessTeam) return denied(res)
      } else if (
        !issue.teamId &&
        identity.flags.has('projects_issue_team_required') &&
        !identity.actor.isAdmin &&
        identity.actor.kind !== 'agent'
      ) {
        return denied(res)
      }

      if (!issue.projectId && !issue.teamId) {
        if (
          identity.actor.denied ||
          identity.actor.delegatedProjectId ||
          (identity.actor.memberType && identity.actor.memberType !== 'member')
        )
          return denied(res)
      }

      // Moving an Issue to a different Project requires write access on the destination Project.
      if (
        req.method === 'PATCH' &&
        req.baseUrl.endsWith('/issues') &&
        req.body?.projectId &&
        req.body.projectId !== issue.projectId
      ) {
        const dest = await projects.resolveProject(
          identity.tenantId,
          String(req.body.projectId)
        )
        const destRow = dest
          ? await loadProjectAccessRow(identity.tenantId, dest.id)
          : null
        if (!destRow) return denied(res)
        const destDecision = await evaluateProjectAccess(
          destRow,
          identity.actor,
          'write',
          { notFoundCode: 'projects/issue-not-found' }
        )
        if (!destDecision.allowed)
          return sendProjectsError(res, destDecision.error.code)
      }

      if (
        req.method === 'PATCH' &&
        req.baseUrl.endsWith('/issues') &&
        req.body?.teamId &&
        req.body.teamId !== issue.teamId &&
        identity.principal &&
        !identity.actor.isAdmin &&
        identity.actor.kind !== 'agent'
      ) {
        const canMove = issue.teamId
          ? await canMoveTeamIssue(
              identity.principal,
              issue.teamId,
              String(req.body.teamId)
            )
          : await canCreateIssueForTeam(
              identity.principal,
              String(req.body.teamId)
            )
        if (!canMove) return denied(res)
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
 * Read check for an Issue's nested resources (for example Comment reactions,
 * followers, attachments) outside the Issue router: applies the same unified
 * project + Team read check.
 */
export async function canReadIssueForRequest(
  req: Request,
  res: Response,
  issueId: string
): Promise<boolean> {
  const identity = await resolveIssueTeamIdentity(req, res)
  if (!identity) return true
  if (identity.actor.denied) return false
  const issue = await issues.resolveIssue(identity.tenantId, issueId)
  if (!issue) return false
  if (issue.projectId) {
    const projectRow = await loadProjectAccessRow(
      identity.tenantId,
      issue.projectId
    )
    if (!projectRow) return false
    const decision = await evaluateProjectAccess(
      projectRow,
      identity.actor,
      'read'
    )
    if (!decision.allowed) return false
  }
  if (
    issue.teamId &&
    identity.principal &&
    !identity.actor.isAdmin &&
    identity.actor.kind !== 'agent'
  ) {
    if (!(await canReadTeamIssue(identity.principal, issue.teamId)))
      return false
  }
  if (!issue.projectId && !issue.teamId) {
    if (
      identity.actor.delegatedProjectId ||
      (identity.actor.memberType && identity.actor.memberType !== 'member')
    )
      return false
  }
  return true
}

export type { CoreTeamPerson }
