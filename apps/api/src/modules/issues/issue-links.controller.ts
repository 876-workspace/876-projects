import type { Request, Response } from 'express'

import { getSessionUserId } from '../../http/session-auth.js'
import { canBulkEditIssue, canReadIssueForRequest, resolveIssueTeamIdentity } from './issue-team-authorization.js'
import { resolveIssue } from './issues.service.js'
import { sendProjectsError, sendProjectsList, sendProjectsResult } from '../../http/result.js'
import {
  createIssueDependencyBodySchema,
  createIssueRelationBodySchema,
  issueLinkIdParamsSchema,
  issueLinkParamsSchema,
  markDuplicateBodySchema,
  scheduleSuggestionBodySchema,
  updateIssueDependencyBodySchema,
} from './issue-links.schemas.js'
import * as service from './issue-links.service.js'
import { mutationContext } from './issues.controller.js'

export async function listRelations(req: Request, res: Response) {
  const params = issueLinkParamsSchema.parse(req.params)
  return sendProjectsList(
    res,
    await service.listRelations(params.organizationId, params.issueRef),
    `/v1/organizations/${params.organizationId}/issues/${params.issueRef}/relations`
  )
}

export async function createRelation(req: Request, res: Response) {
  const params = issueLinkParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.createRelation(
      params.organizationId,
      params.issueRef,
      createIssueRelationBodySchema.parse(req.body),
      mutationContext(req, res).actor
    ),
    201
  )
}

export async function removeRelation(req: Request, res: Response) {
  const params = issueLinkIdParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.removeRelation(
      params.organizationId,
      params.issueRef,
      params.id,
      mutationContext(req, res).actor
    )
  )
}

export async function markDuplicate(req: Request, res: Response) {
  const params = issueLinkParamsSchema.parse(req.params)
  const body = markDuplicateBodySchema.parse(req.body)
  if (getSessionUserId(res)) {
    const identity = await resolveIssueTeamIdentity(req, res)
    const target = identity && await resolveIssue(identity.tenantId, body.canonicalIssueRef)
    if (!identity || !target || !(await canReadIssueForRequest(req, res, target.id)) ||
        !(await canBulkEditIssue(identity, target)))
      return sendProjectsError(res, 'projects/issue-not-found')
  }
  return sendProjectsResult(
    res,
    await service.markDuplicate(
      params.organizationId,
      params.issueRef,
      body,
      mutationContext(req, res).actor
    )
  )
}

export async function listDependencies(req: Request, res: Response) {
  const params = issueLinkParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.listDependencies(params.organizationId, params.issueRef)
  )
}

export async function createDependency(req: Request, res: Response) {
  const params = issueLinkParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.createDependency(
      params.organizationId,
      params.issueRef,
      createIssueDependencyBodySchema.parse(req.body),
      mutationContext(req, res).actor
    ),
    201
  )
}

export async function updateDependency(req: Request, res: Response) {
  const params = issueLinkIdParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.updateDependency(
      params.organizationId,
      params.issueRef,
      params.id,
      updateIssueDependencyBodySchema.parse(req.body),
      mutationContext(req, res).actor
    )
  )
}

export async function removeDependency(req: Request, res: Response) {
  const params = issueLinkIdParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.removeDependency(
      params.organizationId,
      params.issueRef,
      params.id,
      mutationContext(req, res).actor
    )
  )
}

export async function suggestSchedule(req: Request, res: Response) {
  const params = issueLinkParamsSchema.parse(req.params)
  scheduleSuggestionBodySchema.parse(req.body ?? {})
  return sendProjectsResult(
    res,
    await service.suggestSchedule(params.organizationId, params.issueRef)
  )
}
