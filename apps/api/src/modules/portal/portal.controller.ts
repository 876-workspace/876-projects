import type { Request, Response } from 'express'

import { sendProjectsList, sendProjectsResult } from '../../http/result.js'
import { portalContext, portalScope, type PortalScopeInput } from './portal-auth.js'
import {
  portalActivityQuerySchema,
  portalCreateCommentBodySchema,
  portalCreateDiscussionPostBodySchema,
  portalDiscussionParamsSchema,
  portalIssueParamsSchema,
  portalListQuerySchema,
  portalGoalParamsSchema,
  portalParamsSchema,
} from './portal.schemas.js'
import * as service from './portal.service.js'

function portalListUrl(scope: PortalScopeInput, section: string) {
  const { organizationId, projectId } = scope
  const prefix = 'contact' in scope ? '/x/client-portal' : ''
  return `/portal/organizations/${organizationId}${prefix}/projects/${projectId}/${section}`
}

export async function listIssues(req: Request, res: Response) {
  const scope = portalScope(portalContext(res))
  const query = portalListQuerySchema.parse(req.query)
  const result = await service.listIssues(scope, query)
  return sendProjectsList(
    res,
    result,
    portalListUrl(scope, 'issues')
  )
}

export async function retrieveIssue(req: Request, res: Response) {
  const params = portalIssueParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.retrieveIssue(
      portalScope(portalContext(res)),
      params.issueRef
    )
  )
}

export async function listIssueComments(req: Request, res: Response) {
  const params = portalIssueParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.listIssueComments(
      portalScope(portalContext(res)),
      params.issueRef
    )
  )
}

export async function listGoals(req: Request, res: Response) {
  const scope = portalScope(portalContext(res))
  const query = portalListQuerySchema.parse(req.query)
  const result = await service.listGoals(scope, query)
  return sendProjectsList(
    res,
    result,
    portalListUrl(scope, 'goals')
  )
}

export async function retrieveGoal(req: Request, res: Response) {
  const params = portalGoalParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.retrieveGoal(
      portalScope(portalContext(res)),
      params.goalId
    )
  )
}

export async function listGoalComments(req: Request, res: Response) {
  const params = portalGoalParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.listGoalComments(
      portalScope(portalContext(res)),
      params.goalId
    )
  )
}

export async function listDiscussions(req: Request, res: Response) {
  const scope = portalScope(portalContext(res))
  void portalParamsSchema.parse(req.params)
  const query = portalListQuerySchema.parse(req.query)
  const result = await service.listDiscussions(scope, query)
  return sendProjectsList(
    res,
    result,
    portalListUrl(scope, 'discussions')
  )
}

export async function retrieveDiscussion(req: Request, res: Response) {
  const params = portalDiscussionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.retrieveDiscussion(
      portalScope(portalContext(res)),
      params.discussionId,
      portalListQuerySchema.parse(req.query)
    )
  )
}

export async function listAttachments(req: Request, res: Response) {
  const scope = portalScope(portalContext(res))
  void portalParamsSchema.parse(req.params)
  const query = portalListQuerySchema.parse(req.query)
  const result = await service.listAttachments(scope, query)
  return sendProjectsList(
    res,
    result,
    portalListUrl(scope, 'attachments')
  )
}

export async function listActivity(req: Request, res: Response) {
  const scope = portalScope(portalContext(res))
  void portalParamsSchema.parse(req.params)
  const query = portalActivityQuerySchema.parse(req.query)
  return sendProjectsResult(res, await service.listActivity(scope, query))
}

export async function getTimeByGoal(req: Request, res: Response) {
  void portalParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.getTimeByGoal(portalScope(portalContext(res)))
  )
}

export async function listInvoices(req: Request, res: Response) {
  void portalParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.listInvoices(portalScope(portalContext(res)))
  )
}

export async function createIssueComment(req: Request, res: Response) {
  const params = portalIssueParamsSchema.parse(req.params)
  const body = portalCreateCommentBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.createIssueComment(
      portalScope(portalContext(res)),
      params.issueRef,
      body
    ),
    201
  )
}

export async function createGoalComment(req: Request, res: Response) {
  const params = portalGoalParamsSchema.parse(req.params)
  const body = portalCreateCommentBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.createGoalComment(
      portalScope(portalContext(res)),
      params.goalId,
      body
    ),
    201
  )
}

export async function createDiscussionPost(req: Request, res: Response) {
  const params = portalDiscussionParamsSchema.parse(req.params)
  const body = portalCreateDiscussionPostBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.createDiscussionPost(
      portalScope(portalContext(res)),
      params.discussionId,
      body
    ),
    201
  )
}
