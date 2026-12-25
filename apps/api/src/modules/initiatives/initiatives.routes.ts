import { Router } from 'express'

import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import {
  attachOrganizationProjectScope,
  requireProjectAccess,
} from '../software/project-access.js'
import { viewOr } from '../list-views/resource-list.js'
import { initiativeList } from './initiative-view.js'
import * as controller from './initiatives.controller.js'

const view = requireInternalKeyOrSession({
  module: 'projects',
  permission: 'projects.view',
})
const edit = requireInternalKeyOrSession({
  module: 'projects',
  permission: 'projects.edit',
})

/** Mounted at /v1/organizations/:organizationId/initiatives. */
export function createInitiativesRouter(): Router {
  const router = Router({ mergeParams: true })
  router.get(
    '/',
    view,
    attachOrganizationProjectScope(),
    viewOr(initiativeList.list, controller.list)
  )
  router.get(
    '/counts',
    view,
    attachOrganizationProjectScope(),
    initiativeList.counts
  )
  router.get(
    '/view-fields',
    view,
    attachOrganizationProjectScope(),
    initiativeList.viewFields
  )
  router.post('/', edit, controller.create)
  router.get(
    '/rollups',
    view,
    attachOrganizationProjectScope(),
    controller.listRollups
  )
  router.get('/:initiativeId', view, controller.retrieve)
  router.patch('/:initiativeId', edit, controller.update)
  router.delete('/:initiativeId', edit, controller.remove)
  router.get(
    '/:initiativeId/rollup',
    view,
    attachOrganizationProjectScope(),
    controller.retrieveRollup
  )
  router.get('/:initiativeId/children', view, controller.listChildren)
  router.get('/:initiativeId/activity', view, controller.listActivity)
  router.post('/:initiativeId/parent', edit, controller.reparent)
  router.get(
    '/:initiativeId/projects',
    view,
    attachOrganizationProjectScope(),
    controller.listProjects
  )
  router.post(
    '/:initiativeId/projects',
    edit,
    attachOrganizationProjectScope(),
    controller.attachProject
  )
  router.put(
    '/:initiativeId/projects/order',
    edit,
    attachOrganizationProjectScope(),
    controller.reorderProjects
  )
  router.post('/:initiativeId/projects/new', edit, controller.createProject)
  router.delete(
    '/:initiativeId/projects/:projectId',
    edit,
    requireProjectAccess('write'),
    controller.detachProject
  )
  router.get('/:initiativeId/labels', view, controller.listLabels)
  router.put('/:initiativeId/labels', edit, controller.setLabels)
  return router
}

/** Mounted at /v1/organizations/:organizationId/projects/:projectId/initiatives. */
export function createProjectInitiativesRouter(): Router {
  const router = Router({ mergeParams: true })
  router.get(
    '/',
    view,
    requireProjectAccess('read'),
    controller.listProjectInitiatives
  )
  return router
}
