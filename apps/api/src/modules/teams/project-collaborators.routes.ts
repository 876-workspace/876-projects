import { Router } from 'express'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import { requireProjectAccess } from '../software/project-access.js'
import { resolvePeopleContext } from './teams.controller.js'
import * as controller from './project-collaborators.controller.js'

export function createProjectCollaboratorsRouter(): Router {
  const router = Router({ mergeParams: true })
  router.get(
    '/',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    requireProjectAccess('read'),
    resolvePeopleContext,
    controller.list
  )
  router.post(
    '/',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.edit',
    }),
    requireProjectAccess('write'),
    resolvePeopleContext,
    controller.add
  )
  router.patch(
    '/:membershipId',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.edit',
    }),
    requireProjectAccess('write'),
    resolvePeopleContext,
    controller.update
  )
  router.delete(
    '/:membershipId',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.edit',
    }),
    requireProjectAccess('write'),
    resolvePeopleContext,
    controller.remove
  )
  return router
}
