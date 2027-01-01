import type { NextFunction, Request, RequestHandler, Response } from 'express'

import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import { sendProjectsError, toClientError } from '../../http/result.js'
import * as issues from '../issues/index.js'
import { findPlanProjectId } from '../plans/index.js'
import {
  canReadSharedScope,
  canWriteSharedScope,
  evaluateProjectAccess,
  isPlainService,
  requireProjectAccessVia,
  resolveProjectActor,
  resolveProjectScope,
  sendAccessFailure,
} from '../software/project-access.js'
import * as tenants from '../tenants/index.js'

function param(req: Request, key: string): string {
  const raw = req.params[key]
  return Array.isArray(raw) ? (raw[0] ?? '') : (raw ?? '')
}

async function tenantIdFor(organizationId: string): Promise<string | null> {
  return (await tenants.resolveTenant(organizationId))?.id ?? null
}

export async function projectIdForRun(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenantId = await tenantIdFor(organizationId)
  if (!tenantId) return null
  const run = await prisma.run.findFirst({
    where: { tenantId, id: param(req, 'runId') },
    select: { projectId: true },
  })
  return run?.projectId ?? null
}

export async function projectIdForBrief(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenantId = await tenantIdFor(organizationId)
  if (!tenantId) return null
  const brief = await prisma.brief.findFirst({
    where: { tenantId, id: param(req, 'briefId') },
    select: {
      run: { select: { projectId: true } },
      phase: { select: { projectId: true } },
    },
  })
  return brief?.run?.projectId ?? brief?.phase?.projectId ?? null
}

export async function projectIdForPhase(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenantId = await tenantIdFor(organizationId)
  if (!tenantId) return null
  const phase = await prisma.planPhase.findFirst({
    where: { tenantId, id: param(req, 'phaseId') },
    select: { projectId: true },
  })
  return phase?.projectId ?? null
}

export async function projectIdForGoal(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenantId = await tenantIdFor(organizationId)
  if (!tenantId) return null
  const goal = await prisma.goal.findFirst({
    where: { tenantId, id: param(req, 'goalId') },
    select: { projectId: true },
  })
  return goal?.projectId ?? null
}

export async function projectIdForApproval(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenantId = await tenantIdFor(organizationId)
  if (!tenantId) return null
  const approval = await prisma.deliveryApproval.findFirst({
    where: { tenantId, id: param(req, 'approvalId') },
    select: { projectId: true },
  })
  return approval?.projectId ?? null
}

export async function projectIdForPlan(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenantId = await tenantIdFor(organizationId)
  if (!tenantId) return null
  return findPlanProjectId(tenantId, param(req, 'planId'))
}

export async function projectIdOfExecution(
  organizationId: string,
  executionId: unknown
): Promise<string | null> {
  const tenantId = await tenantIdFor(organizationId)
  if (!tenantId || typeof executionId !== 'string') return null
  // Through the Run, which takes one statement where the relation takes two.
  const run = await prisma.run.findFirst({
    where: { tenantId, executions: { some: { id: executionId } } },
    select: { projectId: true },
  })
  return run?.projectId ?? null
}

export const projectIdForExecution = (req: Request, organizationId: string) =>
  projectIdOfExecution(organizationId, param(req, 'executionId'))

export async function projectIdForReport(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenantId = await tenantIdFor(organizationId)
  if (!tenantId) return null
  const report = await prisma.executionReport.findFirst({
    where: { tenantId, id: param(req, 'reportId') },
    select: { execution: { select: { run: { select: { projectId: true } } } } },
  })
  return report?.execution?.run?.projectId ?? null
}

export async function projectIdForStep(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenantId = await tenantIdFor(organizationId)
  if (!tenantId) return null
  const step = await prisma.runStep.findFirst({
    where: { tenantId, id: param(req, 'stepId') },
    select: { run: { select: { projectId: true } } },
  })
  return step?.run?.projectId ?? null
}

export async function projectIdForVerification(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenantId = await tenantIdFor(organizationId)
  if (!tenantId) return null
  const row = await prisma.verification.findFirst({
    where: { tenantId, id: param(req, 'checkId') },
    select: { run: { select: { projectId: true } } },
  })
  return row?.run?.projectId ?? null
}

export async function projectIdForDependency(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenantId = await tenantIdFor(organizationId)
  if (!tenantId) return null
  const row = await prisma.runDependency.findFirst({
    where: { tenantId, id: param(req, 'dependencyId') },
    select: { run: { select: { projectId: true } } },
  })
  return row?.run?.projectId ?? null
}

export async function projectIdForCriterion(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenantId = await tenantIdFor(organizationId)
  if (!tenantId) return null
  const row = await prisma.issueAcceptanceCriterion.findFirst({
    where: { tenantId, id: param(req, 'criterionId') },
    select: { issue: { select: { projectId: true } } },
  })
  return row?.issue?.projectId ?? null
}

export async function projectIdForCleanupReceipt(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenantId = await tenantIdFor(organizationId)
  if (!tenantId) return null
  const row = await prisma.runCleanupReceipt.findFirst({
    where: { tenantId, id: param(req, 'receiptId') },
    select: { run: { select: { projectId: true } } },
  })
  return row?.run?.projectId ?? null
}

export async function projectIdForIssueRef(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenantId = await tenantIdFor(organizationId)
  if (!tenantId) return null
  const issue = await issues.resolveIssue(tenantId, param(req, 'issueRef'))
  return issue?.projectId ?? null
}

type DelegationReferences = {
  parentExecutionId?: unknown
  briefId?: unknown
  issue?: unknown
}

export async function projectIdsForDelegationBody(
  req: Request,
  organizationId: string,
  body = req.body as DelegationReferences | undefined
): Promise<string[]> {
  const tenantId = await tenantIdFor(organizationId)
  if (!tenantId) return []
  const found = new Set<string>()
  if (typeof body?.briefId === 'string' && body.briefId.trim()) {
    const brief = await prisma.brief.findFirst({
      where: { tenantId, id: body.briefId.trim() },
      select: {
        run: { select: { projectId: true } },
        phase: { select: { projectId: true } },
      },
    })
    const fromBrief = brief?.run?.projectId ?? brief?.phase?.projectId ?? null
    if (fromBrief) found.add(fromBrief)
  }
  if (typeof body?.issue === 'string' && body.issue.trim()) {
    const issue = await issues.resolveIssue(tenantId, body.issue.trim())
    if (issue?.projectId) found.add(issue.projectId)
  }
  if (
    typeof body?.parentExecutionId === 'string' &&
    body.parentExecutionId.trim()
  ) {
    const parent = await prisma.execution.findFirst({
      where: { tenantId, id: body.parentExecutionId.trim() },
      select: { run: { select: { projectId: true } } },
    })
    if (parent?.run?.projectId) found.add(parent.run.projectId)
  }
  return [...found]
}

export async function projectIdForDelegationBody(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const ids = await projectIdsForDelegationBody(req, organizationId)
  return ids[0] ?? null
}

function lazyGuard(
  projectIdFor: (req: Request, organizationId: string) => Promise<string | null>
): RequestHandler {
  return (req, res, next) =>
    requireProjectAccessVia(projectIdFor)(req, res, next)
}

export async function projectIdForAccessRequest(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenantId = await tenantIdFor(organizationId)
  if (!tenantId) return null
  const row = await prisma.delegationAccessRequest.findFirst({
    where: { tenantId, id: param(req, 'requestId') },
    select: { executionId: true, tokenId: true, issueId: true },
  })
  if (!row) return null
  if (row.issueId) {
    const issue = await prisma.issue.findFirst({
      where: { tenantId, id: row.issueId },
      select: { projectId: true },
    })
    if (issue?.projectId) return issue.projectId
  }
  if (row.tokenId) {
    const token = await prisma.delegationToken.findFirst({
      where: { tenantId, id: row.tokenId },
      select: { projectId: true },
    })
    if (token?.projectId) return token.projectId
  }
  if (row.executionId) {
    const execution = await prisma.execution.findFirst({
      where: { tenantId, id: row.executionId },
      select: { run: { select: { projectId: true } } },
    })
    if (execution?.run?.projectId) return execution.run.projectId
  }
  return null
}

export async function projectIdForDelegationToken(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenantId = await tenantIdFor(organizationId)
  if (!tenantId) return null
  const row = await prisma.delegationToken.findFirst({
    where: { tenantId, id: param(req, 'tokenId') },
    select: { projectId: true },
  })
  return row?.projectId ?? null
}

export const guardRun = lazyGuard(projectIdForRun)
export const guardBrief = lazyGuard(projectIdForBrief)
export const guardPhase = lazyGuard(projectIdForPhase)
export const guardPlan = lazyGuard(projectIdForPlan)
export const guardGoal = lazyGuard(projectIdForGoal)
export const guardApproval = lazyGuard(projectIdForApproval)
export const guardExecution = lazyGuard(projectIdForExecution)
export const guardReport = lazyGuard(projectIdForReport)
export const guardStep = lazyGuard(projectIdForStep)
export const guardVerification = lazyGuard(projectIdForVerification)
export const guardDependency = lazyGuard(projectIdForDependency)
export const guardCriterion = lazyGuard(projectIdForCriterion)
export const guardCleanupReceipt = lazyGuard(projectIdForCleanupReceipt)
export const guardIssue = lazyGuard(projectIdForIssueRef)
export const guardAccessRequest = lazyGuard(projectIdForAccessRequest)
export const guardDelegationToken = lazyGuard(projectIdForDelegationToken)

/** Guards delegation body across EVERY referenced project (brief, issue, parentExecution). */
export const guardDelegationBody: RequestHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const organizationId = param(req, 'organizationId')
    if (!organizationId) {
      return sendProjectsError(res, 'projects/project-not-found')
    }
    const actor = await resolveProjectActor(req, res)
    if (isPlainService(actor)) {
      if (actor.operatorRead)
        return sendProjectsError(res, 'projects/forbidden')
      return next()
    }
    const projectIds = await projectIdsForDelegationBody(req, organizationId)
    if (projectIds.length === 0) {
      return sendProjectsError(res, 'projects/project-not-found')
    }
    const access =
      req.method === 'GET' || req.method === 'HEAD' ? 'read' : 'write'
    for (const projectId of projectIds) {
      const checked = await resolveProjectScope(
        organizationId,
        projectId,
        actor,
        access
      )
      if (checked.error) {
        // A parent on another project than the launch's work, which the caller
        // cannot write, gets the same answer as a parent that does not exist.
        const own = await projectIdsForDelegationBody(req, organizationId, {
          ...(req.body as DelegationReferences | undefined),
          parentExecutionId: undefined,
        })
        if (own.length > 0 && !own.includes(projectId)) {
          return sendProjectsError(res, 'projects/execution-parent-not-found')
        }
        return res
          .status(checked.error.httpStatus)
          .json({ data: null, error: toClientError(checked.error) })
      }
    }
    next()
  } catch (error) {
    if (sendAccessFailure(res, error)) return
    next(error)
  }
}

/**
 * Guards `/delivery/decisions/:decisionId/*` routes. A project-owned Decision
 * checks the one access function on its project; a shared (org-wide) Decision
 * (`projectId = null`) is hidden from guests and project-scoped workers, and
 * writable only by callers with write access to the shared scope.
 */
export const guardDecision: RequestHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const organizationId = param(req, 'organizationId')
    const decisionId = param(req, 'decisionId')
    const tenantId = organizationId ? await tenantIdFor(organizationId) : null
    if (!organizationId || !tenantId || !decisionId) {
      const missing = getError('projects/decision-not-found')
      return res
        .status(missing.httpStatus)
        .json({ data: null, error: toClientError(missing) })
    }
    const actor = await resolveProjectActor(req, res, tenantId)
    if (isPlainService(actor)) {
      const access =
        req.method === 'GET' || req.method === 'HEAD' ? 'read' : 'write'
      if (actor.operatorRead && access === 'write') {
        return sendProjectsError(res, 'projects/forbidden')
      }
      return next()
    }
    const decision = await prisma.decision.findFirst({
      where: { tenantId, id: decisionId },
      select: {
        id: true,
        projectId: true,
        run: { select: { projectId: true } },
        phase: { select: { projectId: true } },
      },
    })
    if (!decision) {
      const missing = getError('projects/decision-not-found')
      return res
        .status(missing.httpStatus)
        .json({ data: null, error: toClientError(missing) })
    }
    const projectId =
      decision.projectId ??
      decision.run?.projectId ??
      decision.phase?.projectId ??
      null
    const access =
      req.method === 'GET' || req.method === 'HEAD' ? 'read' : 'write'
    if (projectId) {
      const project = await prisma.project.findFirst({
        where: { tenantId, id: projectId },
        select: { id: true, tenantId: true, visibility: true },
      })
      if (!project) {
        const missing = getError('projects/decision-not-found')
        return res
          .status(missing.httpStatus)
          .json({ data: null, error: toClientError(missing) })
      }
      const checked = await evaluateProjectAccess(project, actor, access, {
        notFoundCode: 'projects/decision-not-found',
      })
      if (!checked.allowed) {
        return res
          .status(checked.error.httpStatus)
          .json({ data: null, error: toClientError(checked.error) })
      }
      return next()
    }
    // Shared Decision (`projectId = null`): hidden from guests, denied users, project-scoped workers, and guest/denied-launched agents.
    if (!canReadSharedScope(actor)) {
      const missing = getError('projects/decision-not-found')
      return res
        .status(missing.httpStatus)
        .json({ data: null, error: toClientError(missing) })
    }
    if (access === 'write') {
      const shared = await canWriteSharedScope(tenantId, actor)
      if (!shared.ok) {
        return res
          .status(shared.error.httpStatus)
          .json({ data: null, error: toClientError(shared.error) })
      }
    }
    next()
  } catch (error) {
    if (sendAccessFailure(res, error)) return
    next(error)
  }
}
