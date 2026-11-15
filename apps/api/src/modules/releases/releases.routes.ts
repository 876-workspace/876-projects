import { Router } from 'express'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import * as controller from './releases.controller.js'

const read = requireInternalKeyOrSession({
  module: 'projects',
  permission: 'projects.view',
})
const manage = requireInternalKeyOrSession({
  module: 'projects',
  permission: 'releases.manage',
})
const record = requireInternalKeyOrSession({
  module: 'projects',
  permission: 'deployments.record',
})

export function createReleasesRouter(): Router {
  const router = Router({ mergeParams: true })

  router.get('/', read, controller.list)
  router.post('/', manage, controller.create)
  router.post('/prepare', manage, controller.prepare)
  router.get('/:releaseId', read, controller.retrieve)
  router.get('/:releaseId/page', read, controller.page)
  // Moving a Release to released or withdrawn also needs releases.publish (checked in the controller).
  router.patch('/:releaseId', manage, controller.update)
  router.delete('/:releaseId', manage, controller.remove)

  return router
}

export function createReleaseUnitsRouter(): Router {
  const router = Router({ mergeParams: true })

  router.get('/', read, controller.listUnits)
  router.post('/', manage, controller.createUnit)
  router.get('/:unitId', read, controller.retrieveUnit)
  router.patch('/:unitId', manage, controller.updateUnit)
  router.get('/:unitId/pending', read, controller.pendingChanges)
  router.get('/:unitId/consumers', read, controller.unitConsumers)
  router.get('/:unitId/current-version', read, controller.currentVersion)

  return router
}

export function createChangeEntriesRouter(): Router {
  const router = Router({ mergeParams: true })
  router.post('/', manage, controller.createChangeEntry)
  return router
}

export function createDeploymentsRouter(): Router {
  const router = Router({ mergeParams: true })
  // Production deployments also need deployments.promote (checked in the controller).
  router.post('/', record, controller.recordDeployment)
  return router
}
