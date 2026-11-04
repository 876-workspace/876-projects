import { Router } from 'express'

import { sendProjectsResult } from '../../http/result.js'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import { getIssueTracesForOrganization } from '../projects/project-traces.service.js'
import { issueTeamAuthorization } from './issue-team-authorization.js'
import { issueParamsSchema } from './issues.schemas.js'

/**
 * Issue traces read across Docs and Plans, so this router is mounted directly
 * from `http/routes.ts` and kept out of `issues/index.ts` to avoid a load cycle.
 */
export function createIssueTracesRouter(
  teamAuthorization: ReturnType<
    typeof issueTeamAuthorization
  > = issueTeamAuthorization()
): Router {
  const router = Router({ mergeParams: true })
  router.get(
    '/:issueRef/traces',
    requireInternalKeyOrSession({
      module: 'issues',
      permission: 'issues.view',
    }),
    teamAuthorization,
    async (req, res) => {
      const params = issueParamsSchema.parse(req.params)
      return sendProjectsResult(
        res,
        await getIssueTracesForOrganization(
          params.organizationId,
          params.issueRef
        )
      )
    }
  )
  return router
}
