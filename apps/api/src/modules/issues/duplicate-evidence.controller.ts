import type { Request, Response } from 'express'
import {
  duplicateEvidenceApplySchema,
  duplicateEvidencePreviewInputSchema,
} from '@876/projects/contracts'
import { requestModules } from '../../http/module-access.js'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import { getSessionPrincipal } from '../../http/session-auth.js'
import {
  canReadIssueForRequest,
  resolveIssueTeamIdentity,
} from './issue-team-authorization.js'
import { issueParamsSchema } from './issues.schemas.js'
import {
  consolidateEvidence,
  previewEvidence,
  readConsolidatedEvidence,
} from './duplicate-evidence.service.js'

async function viewer(
  req: Request,
  res: Response,
  permission: 'issues.view' | 'issues.edit'
) {
  const session = getSessionPrincipal(res)
  if (
    !session?.permissions.includes('issues.view') ||
    !session.permissions.includes(permission)
  ) {
    sendProjectsError(res, 'projects/forbidden')
    return null
  }
  const [identity, modules] = await Promise.all([
    resolveIssueTeamIdentity(req, res),
    requestModules(req),
  ])
  if (
    !identity ||
    identity.actor.kind !== 'person' ||
    identity.userId !== session.userId
  ) {
    sendProjectsError(res, 'projects/forbidden')
    return null
  }
  res.setHeader('Cache-Control', 'private, no-store')
  return {
    identity,
    userId: session.userId,
    customers: Boolean(
      modules?.includes('customers') &&
      session.permissions.includes('projects.view')
    ),
    canRead: (id: string) => canReadIssueForRequest(req, res, id),
  }
}

export async function preview(req: Request, res: Response) {
  const { issueRef } = issueParamsSchema.parse(req.params)
  const access = await viewer(req, res, 'issues.edit')
  if (!access) return
  const { canonicalIssueRef } = duplicateEvidencePreviewInputSchema.parse(
    req.body
  )
  return sendProjectsResult(
    res,
    await previewEvidence(access, issueRef, canonicalIssueRef)
  )
}

export async function apply(req: Request, res: Response) {
  const { issueRef } = issueParamsSchema.parse(req.params)
  const access = await viewer(req, res, 'issues.edit')
  if (!access) return
  return sendProjectsResult(
    res,
    await consolidateEvidence(
      access,
      issueRef,
      duplicateEvidenceApplySchema.parse(req.body)
    )
  )
}

export async function list(req: Request, res: Response) {
  const { issueRef } = issueParamsSchema.parse(req.params)
  const access = await viewer(req, res, 'issues.view')
  if (!access) return
  return sendProjectsResult(
    res,
    await readConsolidatedEvidence(access, issueRef)
  )
}
