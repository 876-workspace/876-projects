import { Router } from 'express'

import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import {
  attachOrganizationProjectScope,
  requireProjectAccess,
} from '../software/project-access.js'
import * as controller from './project-reads.controller.js'

/**
 * Read views composed from several modules. Mounted directly from
 * `http/routes.ts` and kept out of `projects/index.ts`: these reads reach the
 * Docs and Plans public interfaces, which reach back into Projects, so
 * exporting them from the module index would form a load cycle.
 */
export function createProjectReadsRouter(): Router {
  const router = Router({ mergeParams: true })
  router.get(
    '/activity',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    attachOrganizationProjectScope(),
    controller.workspaceActivity
  )
  router.get(
    '/:projectId/activity-union',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    requireProjectAccess('read'),
    controller.activityUnion
  )
  router.get(
    '/:projectId/docs-readiness',
    requireInternalKeyOrSession({
      module: 'documentation',
      permission: 'projects.view',
    }),
    requireProjectAccess('read'),
    controller.docsReadiness
  )
  router.get(
    '/:projectId/docs-provenance/:pageId',
    requireInternalKeyOrSession({
      module: 'documentation',
      permission: 'projects.view',
    }),
    requireProjectAccess('read'),
    controller.docsPageProvenance
  )
  return router
}
