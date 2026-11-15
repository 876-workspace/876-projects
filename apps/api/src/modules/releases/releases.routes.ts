import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import * as controller from './releases.controller.js'

const read = requireInternalKeyOrSession({
  module: 'projects',
  permission: 'projects.view',
})
const edit = requireInternalKeyOrSession({
  module: 'projects',
  permission: 'projects.edit',
})
const manage = requireInternalKeyOrSession({
  module: 'projects',
  permission: 'releases.manage',
})
const record = requireInternalKeyOrSession({
  module: 'projects',
  permission: 'deployments.record',
})
const promote = requireInternalKeyOrSession({
  module: 'projects',
  permission: 'deployments.promote',
})
const publish = requireInternalKeyOrSession({
  module: 'projects',
  permission: 'releases.publish',
})

export function createReleasesRouter(): Router {
  const router = Router({ mergeParams: true })

  router.get('/', read, controller.list)
  router.get('/:releaseId', read, controller.retrieve)
  router.get('/:releaseId/page', read, controller.page)
  router.get('/:releaseId/notes-context', read, controller.notesContext)
  router.patch('/:releaseId/notes', manage, controller.updateNotes)
  router.post('/:releaseId/notes/:view/approve', publish, controller.approveNotes)
  // Moving a Release to released or withdrawn also needs releases.publish (checked in the controller).
  router.patch('/:releaseId', manage, controller.update)
  router.delete('/:releaseId', manage, controller.remove)
  // Production deployments also need deployments.promote (checked in the controller).
  router.post('/:releaseId/deployments', record, controller.recordDeployment)

  return router
}

export function createReleaseUnitsRouter(): Router {
  const router = Router({ mergeParams: true })

  router.get('/', read, controller.listUnits)
  router.post('/', edit, controller.createUnit)
  router.get('/:unitId', read, controller.retrieveUnit)
  router.patch('/:unitId', edit, controller.updateUnit)
  router.get('/:unitId/status', read, controller.unitStatus)
  router.get('/:unitId/whats-new', read, controller.whatsNew)
  router.post('/:unitId/releases/prepare', manage, controller.prepare)
  router.post('/:unitId/change-entries', edit, controller.createChangeEntry)
  router.get('/:unitId/change-entries', read, controller.listChangeEntries)
  router.post('/:unitId/rollback', promote, controller.rollback)
  router.get('/:unitId/impact', read, controller.unitImpact)
  router.post('/:unitId/impact/goal', manage, controller.unitImpactGoal)
  router.get('/:unitId/compare', read, controller.unitCompare)

  return router
}

export function createDeploymentsRouter(): Router {
  const router = Router({ mergeParams: true })
  // Production deployments also need deployments.promote (checked in the service).
  router.patch('/:deploymentId', record, controller.updateDeployment)
  return router
}

export function createOrganizationDeploymentsRouter(): Router {
  const router = Router({ mergeParams: true })
  router.get('/current', read, controller.currentDeployments)
  return router
}

export function createOrganizationReleasesRouter(): Router {
  const router = Router({ mergeParams: true })
  router.get('/shipped', read, controller.shipped)
  return router
}

/** Opt-in, rate-limited public changelog (JSON, RSS, Atom, and JSON Feed). */
export function createPublicChangelogRouter(): Router {
  const router = Router({ mergeParams: true })
  const publicLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      data: null,
      error: {
        code: 'projects/rate-limited',
        message: 'Too many requests. Please slow down and try again.',
      },
    },
  })
  router.get('/:organizationSlug/:unitKey', publicLimit, controller.publicChangelog)
  return router
}
