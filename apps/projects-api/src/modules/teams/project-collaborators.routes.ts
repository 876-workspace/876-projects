import { Router } from 'express'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import { resolveTeamContext } from './teams.controller.js'
import * as controller from './project-collaborators.controller.js'

export function createProjectCollaboratorsRouter(): Router {
  const router = Router({ mergeParams: true })
  router.get(
    '/',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    resolveTeamContext,
    controller.list
  )
  router.post(
    '/',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.edit',
    }),
    resolveTeamContext,
    controller.add
  )
  router.patch(
    '/:membershipId',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.edit',
    }),
    resolveTeamContext,
    controller.update
  )
  router.delete(
    '/:membershipId',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.edit',
    }),
    resolveTeamContext,
    controller.remove
  )
  return router
}
