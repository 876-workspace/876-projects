import type { Request, Response } from 'express'

import { getError } from '../../http/errors.js'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import { getSessionUserId } from '../../http/session-auth.js'
import {
  listReactionsQuerySchema,
  organizationParamsSchema,
  toggleReactionBodySchema,
} from './reactions.schemas.js'
import { canReadIssueForRequest } from '../issues/issue-team-authorization.js'
import {
  resolveProjectActor,
  resolveProjectScope,
  sendAccessFailure,
} from '../software/project-access.js'
import * as service from './reactions.service.js'

export function viewerUserId(req: Request, res: Response): string | null {
  return getSessionUserId(res) ?? req.header('x-actor-user-id')?.trim() ?? null
}

function issueAccess(req: Request, res: Response) {
  return (issueId: string) => canReadIssueForRequest(req, res, issueId)
}

function projectAccess(req: Request, res: Response, organizationId: string) {
  return async (projectId: string) => {
    const actor = await resolveProjectActor(req, res)
    const checked = await resolveProjectScope(
      organizationId,
      projectId,
      actor,
      'read'
    )
    return checked.error === null
  }
}

function handleAccessError(res: Response, error: unknown) {
  if (sendAccessFailure(res, error)) return
  throw error
}

export async function toggle(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = toggleReactionBodySchema.parse(req.body)
  const userId = viewerUserId(req, res)
  if (!userId)
    return sendProjectsResult(
      res,
      getError('projects/forbidden', {
        description: 'Reacting requires an acting user.',
      })
    )
  try {
    return sendProjectsResult(
      res,
      await service.toggle(
        params.organizationId,
        body,
        userId,
        issueAccess(req, res),
        projectAccess(req, res, params.organizationId)
      )
    )
  } catch (error) {
    return handleAccessError(res, error)
  }
}

export async function list(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = listReactionsQuerySchema.parse(req.query)
  try {
    return sendProjectsResult(
      res,
      await service.list(
        params.organizationId,
        query,
        viewerUserId(req, res),
        issueAccess(req, res),
        projectAccess(req, res, params.organizationId)
      )
    )
  } catch (error) {
    return handleAccessError(res, error)
  }
}
