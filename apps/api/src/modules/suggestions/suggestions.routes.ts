import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { attachOrganizationProjectScope } from '../software/project-access.js'
import * as controller from './suggestions.controller.js'

export function createSuggestionsRouter(): Router {
  const router = Router({ mergeParams: true })
  router.get(
    '/suggestions/next-issues',
    requireInternalKey,
    requireModules('issues'),
    attachOrganizationProjectScope(),
    controller.nextIssues
  )
  return router
}
