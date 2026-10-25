import { Router } from 'express'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import { resolveTeamContext } from './teams.controller.js'
import * as controller from './project-teams.controller.js'

export function createProjectTeamsRouter(): Router {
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
    controller.attach
  )
  router.patch(
    '/:teamId',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.edit',
    }),
    resolveTeamContext,
    controller.update
  )
  router.delete(
    '/:teamId',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.edit',
    }),
    resolveTeamContext,
    controller.remove
  )

  return router
}
