import { Router } from 'express'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import { requireProjectAccess } from '../software/project-access.js'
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
    requireProjectAccess('read'),
    resolveTeamContext,
    controller.list
  )
  router.post(
    '/',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.edit',
    }),
    requireProjectAccess('write'),
    resolveTeamContext,
    controller.attach
  )
  router.patch(
    '/:teamId',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.edit',
    }),
    requireProjectAccess('write'),
    resolveTeamContext,
    controller.update
  )
  router.delete(
    '/:teamId',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.edit',
    }),
    requireProjectAccess('write'),
    resolveTeamContext,
    controller.remove
  )

  return router
}
