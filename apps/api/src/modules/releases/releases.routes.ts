import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import {
  attachOrganizationProjectScope,
  requireProjectAccessByMethod,
} from '../software/project-access.js'
import { routeResourceList } from '../list-views/resource-list.js'
import { releaseList } from './release-view.js'
import * as controller from './releases.controller.js'

function releaseGuards() {
  return {
    read: requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    edit: requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.edit',
    }),
    manage: requireInternalKeyOrSession({
      module: 'projects',
      permission: 'releases.manage',
    }),
    record: requireInternalKeyOrSession({
      module: 'projects',
      permission: 'deployments.record',
    }),
    promote: requireInternalKeyOrSession({
      module: 'projects',
      permission: 'deployments.promote',
    }),
    publish: requireInternalKeyOrSession({
      module: 'projects',
      permission: 'releases.publish',
    }),
  }
}

export function createReleasesRouter(): Router {
  const router = Router({ mergeParams: true })
  const { read, manage, record, publish } = releaseGuards()

  router.get('/', read, requireProjectAccessByMethod, controller.list)
  router.get('/:releaseId', read, requireProjectAccessByMethod, controller.retrieve)
  router.get('/:releaseId/page', read, requireProjectAccessByMethod, controller.page)
  router.get('/:releaseId/notes-context', read, requireProjectAccessByMethod, controller.notesContext)
  router.patch('/:releaseId/notes', manage, requireProjectAccessByMethod, controller.updateNotes)
  router.post('/:releaseId/notes/:view/approve', publish, requireProjectAccessByMethod, controller.approveNotes)
  // Moving a Release to released or withdrawn also needs releases.publish (checked in the controller).
  router.patch('/:releaseId', manage, requireProjectAccessByMethod, controller.update)
  router.delete('/:releaseId', manage, requireProjectAccessByMethod, controller.remove)
  // Production deployments also need deployments.promote (checked in the controller).
  router.post('/:releaseId/deployments', record, requireProjectAccessByMethod, controller.recordDeployment)

  return router
}

export function createReleaseUnitsRouter(): Router {
  const router = Router({ mergeParams: true })
  const { read, edit, manage, promote } = releaseGuards()

  router.get('/', read, requireProjectAccessByMethod, controller.listUnits)
  router.post('/', edit, requireProjectAccessByMethod, controller.createUnit)
  router.get('/:unitId', read, requireProjectAccessByMethod, controller.retrieveUnit)
  router.patch('/:unitId', edit, requireProjectAccessByMethod, controller.updateUnit)
  router.get('/:unitId/status', read, requireProjectAccessByMethod, controller.unitStatus)
  router.get('/:unitId/whats-new', read, requireProjectAccessByMethod, controller.whatsNew)
  router.post('/:unitId/releases/prepare', manage, requireProjectAccessByMethod, controller.prepare)
  router.post('/:unitId/change-entries', edit, requireProjectAccessByMethod, controller.createChangeEntry)
  router.get('/:unitId/change-entries', read, requireProjectAccessByMethod, controller.listChangeEntries)
  router.post('/:unitId/rollback', promote, requireProjectAccessByMethod, controller.rollback)
  router.get('/:unitId/impact', read, requireProjectAccessByMethod, controller.unitImpact)
  router.post('/:unitId/impact/goal', manage, requireProjectAccessByMethod, controller.unitImpactGoal)
  router.get('/:unitId/compare', read, requireProjectAccessByMethod, controller.unitCompare)

  return router
}

export function createDeploymentsRouter(): Router {
  const router = Router({ mergeParams: true })
  const { record } = releaseGuards()
  // Production deployments also need deployments.promote (checked in the service).
  router.patch('/:deploymentId', record, requireProjectAccessByMethod, controller.updateDeployment)
  return router
}

export function createOrganizationDeploymentsRouter(): Router {
  const router = Router({ mergeParams: true })
  const { read } = releaseGuards()
  router.get(
    '/current',
    read,
    attachOrganizationProjectScope(),
    controller.currentDeployments
  )
  return router
}

export function createOrganizationReleasesRouter(): Router {
  const router = Router({ mergeParams: true })
  const { read } = releaseGuards()
  router.get(
    '/shipped',
    read,
    attachOrganizationProjectScope(),
    controller.shipped
  )
  routeResourceList(
    router,
    '/',
    [read, attachOrganizationProjectScope()],
    releaseList
  )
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
