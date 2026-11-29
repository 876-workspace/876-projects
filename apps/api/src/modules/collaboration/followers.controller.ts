import type { Request, Response } from 'express'

import { getError, type ProjectsError } from '../../http/errors.js'
import {
  sendProjectsError,
  sendProjectsList,
  sendProjectsResult,
} from '../../http/result.js'
import { getSessionUserId } from '../../http/session-auth.js'
import { SessionIdentityUnavailable } from '../../platform/identity-unavailable.js'
import * as issues from '../issues/index.js'
import { canReadIssueForRequest } from '../issues/issue-team-authorization.js'
import {
  resolveProjectActor,
  resolveProjectScope,
} from '../software/project-access.js'
import { TeamOperationError } from '../teams/index.js'
import * as tenants from '../tenants/index.js'
import * as workStructure from '../work-structure/index.js'
import {
  followBodySchema,
  listFollowersQuerySchema,
  organizationParamsSchema,
  subscriptionSubjectSchema,
  unfollowQuerySchema,
} from './followers.schemas.js'
import * as service from './followers.service.js'

async function ensureSubjectReadable(
  req: Request,
  res: Response,
  organizationId: string,
  subjectType: string,
  subjectId: string
): Promise<ProjectsError | null> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return getError('projects/tenant-not-found')
  if (subjectType === 'project') {
    const actor = await resolveProjectActor(req, res, tenant.id)
    const checked = await resolveProjectScope(
      organizationId,
      subjectId,
      actor,
      'read'
    )
    return checked.error
  }
  if (subjectType === 'work-item') {
    const issue = await issues.resolveIssue(tenant.id, subjectId)
    if (!issue || issue.deletedAt !== null)
      return getError('projects/issue-not-found')
    const readable = await canReadIssueForRequest(req, res, issue.id)
    return readable ? null : getError('projects/issue-not-found')
  }
  const goal = await workStructure.resolveGoalById(tenant.id, subjectId)
  if (!goal) return getError('projects/goal-not-found')
  const actor = await resolveProjectActor(req, res, tenant.id)
  const checked = await resolveProjectScope(
    organizationId,
    goal.projectId,
    actor,
    'read',
    { notFoundCode: 'projects/goal-not-found' }
  )
  return checked.error
}

export async function follow(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = followBodySchema.parse(req.body)
  try {
    const denied = await ensureSubjectReadable(
      req,
      res,
      params.organizationId,
      body.subjectType,
      body.subjectId
    )
    if (denied) return sendProjectsResult(res, { data: null, error: denied })
  } catch (error) {
    if (error instanceof SessionIdentityUnavailable)
      return sendProjectsError(res, 'projects/identity-unavailable')
    if (error instanceof TeamOperationError)
      return sendProjectsError(res, error.code)
    throw error
  }
  const result = await service.follow(params.organizationId, body)
  return sendProjectsResult(res, result, 201)
}

export async function unfollow(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = unfollowQuerySchema.parse(req.query)
  try {
    const denied = await ensureSubjectReadable(
      req,
      res,
      params.organizationId,
      query.subjectType,
      query.subjectId
    )
    if (denied) return sendProjectsResult(res, { data: null, error: denied })
  } catch (error) {
    if (error instanceof SessionIdentityUnavailable)
      return sendProjectsError(res, 'projects/identity-unavailable')
    if (error instanceof TeamOperationError)
      return sendProjectsError(res, error.code)
    throw error
  }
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
  try {
    const denied = await ensureSubjectReadable(
      req,
      res,
      params.organizationId,
      query.subjectType,
      query.subjectId
    )
    if (denied) return sendProjectsResult(res, { data: null, error: denied })
  } catch (error) {
    if (error instanceof SessionIdentityUnavailable)
      return sendProjectsError(res, 'projects/identity-unavailable')
    if (error instanceof TeamOperationError)
      return sendProjectsError(res, error.code)
    throw error
  }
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
    if (subject.subjectType !== 'work-item') {
      const denied = await ensureSubjectReadable(
        req,
        res,
        params.organizationId,
        subject.subjectType,
        subject.subjectId
      )
      if (denied) return sendProjectsResult(res, { data: null, error: denied })
    }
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
