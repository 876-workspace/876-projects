import type { Request, Response } from 'express'

import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import { getSessionPrincipal } from '../../http/session-auth.js'
import {
  actorFromRequest,
  canReadSharedScope,
  getRequestProjectAccessScope,
  readableTeamIdsFor,
} from '../software/project-access.js'
import {
  nextIssuesQuerySchema,
  suggestionsParamsSchema,
} from './suggestions.schemas.js'
import * as service from './suggestions.service.js'

export async function nextIssues(req: Request, res: Response) {
  const params = suggestionsParamsSchema.parse(req.params)
  const query = nextIssuesQuerySchema.parse(req.query)
  const principal = getSessionPrincipal(res)
  // A signed-in person reads only their own suggestions and needs Issue access.
  if (
    principal &&
    (!principal.permissions.includes('issues.view') ||
      (query.scope === 'user' && query.id !== principal.userId))
  )
    return sendProjectsError(res, 'projects/forbidden')

  const scope = getRequestProjectAccessScope(res)
  const actor = actorFromRequest(req, res)
  const access =
    scope !== null && !scope.unrestricted
      ? {
          projectIds: [...scope.readableIds],
          allowShared: canReadSharedScope(actor),
          teamIds: await readableTeamIdsFor(actor),
        }
      : null
  // A membership only widens "my projects" when it belongs to the asked user.
  const isSelf = [
    principal?.userId,
    actor.userId,
    actor.attestedUserId,
  ].includes(query.id)

  return sendProjectsResult(
    res,
    await service.suggestNextIssues(params.organizationId, {
      scope: { type: query.scope, id: query.id },
      limit: query.limit,
      access,
      membershipId: isSelf ? (actor.membershipId ?? null) : null,
    })
  )
}
