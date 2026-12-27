import type { NextFunction, Request, RequestHandler, Response } from 'express'

import { prisma } from '../../db/index.js'
import { getSessionPrincipal } from '../../http/session-auth.js'
import { sendProjectsError } from '../../http/result.js'
import {
  resolveTeamFlags,
  type CoreTeamPerson,
} from '../../platform/team-identity.js'
import * as projects from '../projects/index.js'
import {
  canReadSharedScope,
  effectiveTeamPrincipal,
  evaluateProjectAccess,
  getAccessibleProjectScope,
  isEffectiveAdmin,
  type KnowledgeActor,
  readableTeamIdsFor,
  resolveProjectActor,
  sendAccessFailure,
} from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
import {
  canCommentTeamIssue,
  canCreateIssueForTeam,
  canEditTeamIssue,
  canMoveTeamIssue,
  canReadTeamIssue,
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

function isActorDenied(actor: KnowledgeActor): boolean {
  return Boolean(
    actor.denied || (actor.kind === 'agent' && actor.launcher?.denied)
  )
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
  const principal = effectiveTeamPrincipal(actor)
  const flags =
    principal && !isEffectiveAdmin(actor) && actor.kind !== 'agent'
      ? await resolveTeamFlags(organizationId)
      : new Set<never>()
  return {
    organizationId,
    tenantId: tenant.id,
    userId: actor.userId ?? actor.attestedUserId ?? null,
    actor,
    principal,
    flags,
  }
}

export async function canBulkEditIssue(
  identity: IssueTeamIdentity,
  issue: { projectId?: string | null; teamId?: string | null }
): Promise<boolean> {
  if (isActorDenied(identity.actor)) return false
  if (isEffectiveAdmin(identity.actor)) return true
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
  } else if (identity.actor.delegatedProjectId) {
    return false
  }
  if (issue.teamId && identity.principal) {
    if (!(await canEditTeamIssue(identity.principal, issue.teamId)))
      return false
  }
  if (!issue.projectId && !issue.teamId) {
    if (!canReadSharedScope(identity.actor)) return false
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
      if (sendAccessFailure(res, error)) return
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
      if (isActorDenied(identity.actor)) {
        if (req.method === 'GET' || req.method === 'HEAD') {
          const issueRef = routeParam(req.params.issueRef)
          if (issueRef) return denied(res)
          ;(res.locals as Record<string, unknown>).issueTeamAccess = {
            readableProjectIds: [],
            readableTeamIds: [],
            allowUnassignedWorkspace: false,
            requireTeam: false,
          } satisfies IssueTeamAccessContext
          return next()
        }
        return denied(res)
      }
      const issueRef = routeParam(req.params.issueRef)
      if (!issueRef) {
        // A check answers for a create, so it passes the same access checks.
        // The route is matched, not the path: `/CHECK/` reaches it too.
        const creating =
          req.method === 'POST' &&
          (req.path === '/' || req.route?.path === '/check')
        if (
          creating &&
          identity.flags.has('projects_issue_team_required') &&
          !isEffectiveAdmin(identity.actor) &&
          !req.body?.teamId
        )
          return sendProjectsError(res, 'projects/team-required')

        if (creating) {
          ;(res.locals as Record<string, unknown>).issueTeamIdentity = identity
          const selectionRef = req.body?.selectionSource?.issueRef
          if (typeof selectionRef === 'string') {
            const source = await issues.resolveIssue(identity.tenantId, selectionRef.trim())
            if (
              identity.actor.kind !== 'person' ||
              !identity.userId ||
              !source ||
              source.deletedAt != null ||
              source.archivedAt != null ||
              !(await canBulkEditIssue(identity, source))
            ) return denied(res)
            res.locals.issueSelectionAuthorization = { userId: identity.userId, sourceId: source.id }
          }
          if (req.body?.savedDraft) {
            const draftPublisher = getSessionPrincipal(res)
            if (
              !draftPublisher ||
              identity.actor.kind !== 'person' ||
              draftPublisher.userId !== identity.userId ||
              !draftPublisher.permissions.includes('issues.create')
            )
              return denied(res)
            res.locals.issueDraftCanPublish = true
          }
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
            identity.actor.delegatedProjectId ||
            (!req.body?.teamId && !canReadSharedScope(identity.actor))
          ) {
            return denied(res)
          }

          const checksTeam = !isEffectiveAdmin(identity.actor)
            ? identity.principal
            : null
          if (checksTeam || res.locals.issueDraftCanPublish) {
            // Without an explicit Team, allocation uses the Project's lead Team.
            const teamId = req.body?.teamId
              ? String(req.body.teamId)
              : await leadTeamId(identity.tenantId, req.body?.projectId)
            if (
              checksTeam &&
              teamId &&
              !(await canCreateIssueForTeam(checksTeam, teamId))
            )
              return denied(res)
            if (res.locals.issueDraftCanPublish)
              res.locals.issueDraftAuthorizedTeamId = teamId
          }
        }

        if (req.method === 'GET' || req.method === 'HEAD') {
          const projectScope = await getAccessibleProjectScope(
            identity.tenantId,
            identity.actor
          )
          const requireTeam =
            !isEffectiveAdmin(identity.actor) &&
            identity.flags.has('projects_issue_team_required')
          const readableTeamIds = await readableTeamIdsFor(identity.actor)
          const allowUnassignedWorkspace = canReadSharedScope(identity.actor)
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
      } else if (identity.actor.delegatedProjectId) {
        return denied(res)
      }

      if (
        issue.teamId &&
        identity.principal &&
        !isEffectiveAdmin(identity.actor)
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
        !isEffectiveAdmin(identity.actor) &&
        identity.actor.kind !== 'agent'
      ) {
        return denied(res)
      }

      if (!issue.projectId && !issue.teamId) {
        if (!canReadSharedScope(identity.actor)) return denied(res)
      }

      // A new dependency changes the graph of both Issues, not just the
      // route anchor. Check both ends with the same tenant-scoped actor.
      if (
        req.method === 'POST' &&
        req.route?.path === '/:issueRef/dependencies'
      ) {
        const refs = [req.body?.predecessorIssueId, req.body?.successorIssueId]
        if (
          refs.every(
            (ref): ref is string => typeof ref === 'string' && ref.trim() !== ''
          )
        ) {
          for (const ref of new Set(refs.map((value) => value.trim()))) {
            if (ref === issueRef || ref === issue.id) continue
            const endpoint = await issues.resolveIssue(identity.tenantId, ref)
            if (!endpoint || !(await canBulkEditIssue(identity, endpoint)))
              return denied(res)
            if (
              !endpoint.teamId &&
              identity.flags.has('projects_issue_team_required') &&
              !isEffectiveAdmin(identity.actor) &&
              identity.actor.kind !== 'agent'
            )
              return denied(res)
          }
        }
      }

      // Moving an Issue to a different Project requires write access on the destination Project,
      // and moving an Issue out of a Project (`projectId: null`) requires shared workspace scope.
      if (
        req.method === 'PATCH' &&
        req.baseUrl.endsWith('/issues') &&
        req.body &&
        typeof req.body === 'object' &&
        'projectId' in req.body &&
        req.body.projectId !== issue.projectId
      ) {
        if (req.body.projectId === null) {
          if (!canReadSharedScope(identity.actor)) return denied(res)
        } else if (req.body.projectId) {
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
      }

      if (
        req.method === 'PATCH' &&
        req.baseUrl.endsWith('/issues') &&
        req.body?.teamId &&
        req.body.teamId !== issue.teamId &&
        identity.principal &&
        !isEffectiveAdmin(identity.actor)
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
      if (sendAccessFailure(res, error)) return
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
  if (isActorDenied(identity.actor)) return false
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
  } else if (identity.actor.delegatedProjectId) {
    return false
  }
  if (issue.teamId && identity.principal && !isEffectiveAdmin(identity.actor)) {
    if (!(await canReadTeamIssue(identity.principal, issue.teamId)))
      return false
  }
  if (!issue.projectId && !issue.teamId) {
    if (!canReadSharedScope(identity.actor)) return false
  }
  return true
}

export type { CoreTeamPerson }
