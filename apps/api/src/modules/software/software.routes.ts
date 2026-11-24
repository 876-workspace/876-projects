import { requireModules } from '../../http/module-access.js'
import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import {
  docsTeamAuthorization,
  organizationDocsTeamAuthorization,
} from '../docs/docs-team-authorization.js'
import * as controller from './software.controller.js'
import * as knowledge from './knowledge.controller.js'

export function createSoftwareRouter(): Router {
  const router = Router({ mergeParams: true })
  router.get(
    '/sources',
    [requireInternalKey, requireModules('documentation')],
    controller.listSources
  )
  router.post(
    '/sources/observe',
    [requireInternalKey, requireModules('documentation')],
    controller.observeSource
  )
  router.get(
    '/',
    [requireInternalKey, requireModules('documentation')],
    controller.list
  )
  router.post(
    '/',
    [requireInternalKey, requireModules('documentation')],
    controller.upsert
  )
  router.post(
    '/seed',
    [requireInternalKey, requireModules('documentation')],
    controller.seedStructuralMap
  )
  router.post(
    '/reconcile',
    [requireInternalKey, requireModules('documentation')],
    controller.reconcile
  )
  router.get(
    '/change-tour',
    [requireInternalKey, requireModules('documentation')],
    controller.tour
  )
  router.get(
    '/overview',
    [requireInternalKey, requireModules('documentation')],
    controller.overview
  )
  router.get(
    '/:entityRef/understanding',
    [
      requireInternalKeyOrSession({
        module: 'documentation',
        anyPermission: ['projects.view', 'docs.maintain'],
      }),
      docsTeamAuthorization(),
      organizationDocsTeamAuthorization(),
    ],
    knowledge.understanding
  )
  router.get(
    '/:entityRef',
    [requireInternalKey, requireModules('documentation')],
    controller.retrieve
  )
  router.get(
    '/:entityRef/detail',
    [requireInternalKey, requireModules('documentation')],
    controller.detail
  )
  router.get(
    [
      '/:entityRef/decisions',
      '/entities/:entityId/decisions',
      '/software/entities/:entityId/decisions',
    ],
    [requireInternalKey, requireModules('documentation')],
    controller.decisions
  )
  router.post(
    '/:entityRef/review',
    [requireInternalKey, requireModules('documentation')],
    controller.review
  )
  router.post(
    '/:entityRef/relations',
    [requireInternalKey, requireModules('documentation')],
    controller.relate
  )
  router.delete(
    '/:entityRef/relations/:relationId',
    [requireInternalKey, requireModules('documentation')],
    controller.removeRelation
  )
  router.post(
    '/:entityRef/bindings',
    [requireInternalKey, requireModules('documentation')],
    controller.bind
  )
  router.post(
    '/:entityRef/bindings/:linkId/review',
    [requireInternalKey, requireModules('documentation')],
    controller.reviewBinding
  )
  router.post(
    '/:entityRef/links',
    [requireInternalKey, requireModules('documentation')],
    controller.linkWork
  )
  return router
}
