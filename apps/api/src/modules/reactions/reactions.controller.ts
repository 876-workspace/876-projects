import type { Request, Response } from 'express'

import { getError } from '../../http/errors.js'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import { getSessionUserId } from '../../http/session-auth.js'
import {
  listReactionsQuerySchema,
  organizationParamsSchema,
  toggleReactionBodySchema,
} from './reactions.schemas.js'
import { SessionIdentityUnavailable } from '../../platform/identity-unavailable.js'
import { canReadIssueForRequest } from '../issues/issue-team-authorization.js'
import { TeamOperationError } from '../teams/index.js'
import * as service from './reactions.service.js'

export function viewerUserId(req: Request, res: Response): string | null {
  return getSessionUserId(res) ?? req.header('x-actor-user-id')?.trim() ?? null
}

function issueAccess(req: Request, res: Response) {
  return (issueId: string) => canReadIssueForRequest(req, res, issueId)
}

function handleAccessError(res: Response, error: unknown) {
  if (error instanceof SessionIdentityUnavailable)
    return sendProjectsError(res, 'projects/identity-unavailable')
  if (error instanceof TeamOperationError)
    return sendProjectsError(res, error.code)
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
        issueAccess(req, res)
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
        issueAccess(req, res)
      )
    )
  } catch (error) {
    return handleAccessError(res, error)
  }
}
