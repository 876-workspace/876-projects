import type { Request, Response } from 'express'

import { getError } from '../../http/errors.js'
import {
  sendProjectsError,
  sendProjectsList,
  sendProjectsResult,
} from '../../http/result.js'
import { getSessionUserId } from '../../http/session-auth.js'
import { SessionIdentityUnavailable } from '../../platform/identity-unavailable.js'
import { canReadIssueForRequest } from '../issues/issue-team-authorization.js'
import { TeamOperationError } from '../teams/index.js'
import {
  followBodySchema,
  listFollowersQuerySchema,
  organizationParamsSchema,
  subscriptionSubjectSchema,
  unfollowQuerySchema,
} from './followers.schemas.js'
import * as service from './followers.service.js'

export async function follow(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = followBodySchema.parse(req.body)
  const result = await service.follow(params.organizationId, body)
  return sendProjectsResult(res, result, 201)
}

export async function unfollow(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = unfollowQuerySchema.parse(req.query)
  const result = await service.unfollow(
    params.organizationId,
    query.subjectType,
    query.subjectId,
    query.userId
  )
  return sendProjectsResult(res, result)
}

export async function list(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = listFollowersQuerySchema.parse(req.query)
  const result = await service.list(params.organizationId, query)
  return sendProjectsList(
    res,
    result,
    `/v1/organizations/${params.organizationId}/followers`
  )
}

function viewerUserId(req: Request, res: Response): string | null {
  return getSessionUserId(res) ?? req.header('x-actor-user-id')?.trim() ?? null
}

async function subscriptionAction(
  req: Request,
  res: Response,
  input: unknown,
  run: (
    organizationId: string,
    subject: ReturnType<typeof subscriptionSubjectSchema.parse>,
    userId: string,
    canReadIssue: service.IssueReadAccess
  ) => ReturnType<typeof service.subscribe>
) {
  const params = organizationParamsSchema.parse(req.params)
  const subject = subscriptionSubjectSchema.parse(input)
  const userId = viewerUserId(req, res)
  if (!userId)
    return sendProjectsResult(
      res,
      getError('projects/forbidden', {
        description: 'Subscriptions require an acting user.',
      })
    )
  try {
    return sendProjectsResult(
      res,
      await run(params.organizationId, subject, userId, (issueId) =>
        canReadIssueForRequest(req, res, issueId)
      )
    )
  } catch (error) {
    if (error instanceof SessionIdentityUnavailable)
      return sendProjectsError(res, 'projects/identity-unavailable')
    if (error instanceof TeamOperationError)
      return sendProjectsError(res, error.code)
    throw error
  }
}

export function subscriptionStatus(req: Request, res: Response) {
  return subscriptionAction(req, res, req.query, service.subscriptionStatus)
}

export function subscribe(req: Request, res: Response) {
  return subscriptionAction(req, res, req.body, service.subscribe)
}

export function unsubscribe(req: Request, res: Response) {
  return subscriptionAction(req, res, req.query, service.unsubscribe)
}
